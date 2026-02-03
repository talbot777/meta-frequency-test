-- ReachHealth Database Schema
-- Version 1.0

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- CORE ENTITIES
-- ============================================

-- Ad Accounts
CREATE TABLE ad_accounts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    meta_ad_account_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ad_accounts_meta_id ON ad_accounts(meta_ad_account_id);

-- Campaigns
CREATE TABLE campaigns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ad_account_id UUID NOT NULL REFERENCES ad_accounts(id) ON DELETE CASCADE,
    meta_campaign_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    objective TEXT,
    optimization_goal TEXT,
    destination_type TEXT, -- instant_form | website | app | unknown
    conversion_event TEXT,
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_campaigns_ad_account ON campaigns(ad_account_id);
CREATE INDEX idx_campaigns_meta_id ON campaigns(meta_campaign_id);

-- Ad Sets
CREATE TABLE adsets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    meta_adset_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_adsets_campaign ON adsets(campaign_id);
CREATE INDEX idx_adsets_meta_id ON adsets(meta_adset_id);

-- Ads
CREATE TABLE ads (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    adset_id UUID REFERENCES adsets(id) ON DELETE SET NULL,
    meta_ad_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    status TEXT NOT NULL,
    creative_type TEXT, -- image | video | carousel | unknown
    creative_hash TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ads_campaign ON ads(campaign_id);
CREATE INDEX idx_ads_adset ON ads(adset_id);
CREATE INDEX idx_ads_meta_id ON ads(meta_ad_id);

-- ============================================
-- SCOPES
-- ============================================

-- Scopes (user-defined campaign groupings)
CREATE TABLE scopes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ad_account_id UUID NOT NULL REFERENCES ad_accounts(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    scope_type TEXT NOT NULL DEFAULT 'custom', -- leadgen | purchase | awareness | custom
    primary_kpi TEXT NOT NULL DEFAULT 'cpl', -- cpl | cpa | roas
    kpi_target NUMERIC,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_scopes_ad_account ON scopes(ad_account_id);

-- Scope-Campaign join table (M:M)
CREATE TABLE scope_campaigns (
    scope_id UUID NOT NULL REFERENCES scopes(id) ON DELETE CASCADE,
    campaign_id UUID NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    weight NUMERIC NOT NULL DEFAULT 1.0,
    PRIMARY KEY (scope_id, campaign_id)
);

CREATE INDEX idx_scope_campaigns_campaign ON scope_campaigns(campaign_id);

-- ============================================
-- DAILY METRICS
-- ============================================

-- Ad Daily Metrics (raw daily ad performance)
CREATE TABLE ad_daily_metrics (
    ad_id UUID NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
    scope_id UUID NOT NULL REFERENCES scopes(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    spend NUMERIC NOT NULL DEFAULT 0,
    impressions BIGINT NOT NULL DEFAULT 0,
    reach BIGINT NOT NULL DEFAULT 0,
    leads BIGINT NOT NULL DEFAULT 0,
    frequency NUMERIC,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (ad_id, scope_id, date)
);

CREATE INDEX idx_ad_daily_metrics_scope_date ON ad_daily_metrics(scope_id, date);
CREATE INDEX idx_ad_daily_metrics_ad_date ON ad_daily_metrics(ad_id, date);

-- Scope Daily Metrics (API-deduped reach for the scope)
CREATE TABLE scope_daily_metrics (
    scope_id UUID NOT NULL REFERENCES scopes(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    spend NUMERIC NOT NULL DEFAULT 0,
    impressions BIGINT NOT NULL DEFAULT 0,
    reach BIGINT NOT NULL DEFAULT 0,
    leads BIGINT NOT NULL DEFAULT 0,
    frequency NUMERIC,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (scope_id, date)
);

CREATE INDEX idx_scope_daily_metrics_scope_date ON scope_daily_metrics(scope_id, date);

-- ============================================
-- DERIVED OUTPUTS
-- ============================================

-- Ad Scorecard (computed scores and roles)
CREATE TABLE ad_scorecard (
    ad_id UUID NOT NULL REFERENCES ads(id) ON DELETE CASCADE,
    scope_id UUID NOT NULL REFERENCES scopes(id) ON DELETE CASCADE,
    window_end_date DATE NOT NULL,
    window_days INT NOT NULL, -- 3 or 7
    converter_score INT NOT NULL DEFAULT 0,
    explorer_score INT NOT NULL DEFAULT 0,
    role TEXT NOT NULL DEFAULT 'candidate_kill', -- converter | explorer | hybrid | candidate_kill
    monopoly_flag BOOLEAN NOT NULL DEFAULT FALSE,
    saturation_context BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (ad_id, scope_id, window_end_date, window_days)
);

CREATE INDEX idx_ad_scorecard_scope_window ON ad_scorecard(scope_id, window_end_date, window_days);
CREATE INDEX idx_ad_scorecard_ad_window ON ad_scorecard(ad_id, window_end_date);

-- Alerts
CREATE TABLE alerts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    scope_id UUID NOT NULL REFERENCES scopes(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    alert_type TEXT NOT NULL, -- monopoly | saturation | explorer_starvation | data_delay
    severity TEXT NOT NULL DEFAULT 'medium', -- low | medium | high
    message TEXT NOT NULL,
    metadata JSONB,
    acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
    acknowledged_at TIMESTAMPTZ,
    acknowledged_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_alerts_scope_date ON alerts(scope_id, date);
CREATE INDEX idx_alerts_type ON alerts(alert_type);
CREATE INDEX idx_alerts_unacknowledged ON alerts(scope_id) WHERE acknowledged = FALSE;

-- ============================================
-- VIEWS FOR COMMON QUERIES
-- ============================================

-- View: Latest 7-day scorecard per ad per scope
CREATE VIEW v_latest_scorecard_7d AS
SELECT DISTINCT ON (ad_id, scope_id)
    ad_id,
    scope_id,
    window_end_date,
    converter_score,
    explorer_score,
    role,
    monopoly_flag,
    saturation_context,
    notes,
    updated_at
FROM ad_scorecard
WHERE window_days = 7
ORDER BY ad_id, scope_id, window_end_date DESC;

-- View: Latest 3-day scorecard per ad per scope
CREATE VIEW v_latest_scorecard_3d AS
SELECT DISTINCT ON (ad_id, scope_id)
    ad_id,
    scope_id,
    window_end_date,
    converter_score,
    explorer_score,
    role,
    monopoly_flag,
    saturation_context,
    notes,
    updated_at
FROM ad_scorecard
WHERE window_days = 3
ORDER BY ad_id, scope_id, window_end_date DESC;

-- View: Active unacknowledged alerts
CREATE VIEW v_active_alerts AS
SELECT
    a.*,
    s.name as scope_name,
    s.ad_account_id
FROM alerts a
JOIN scopes s ON a.scope_id = s.id
WHERE a.acknowledged = FALSE
ORDER BY
    CASE a.severity
        WHEN 'high' THEN 1
        WHEN 'medium' THEN 2
        WHEN 'low' THEN 3
    END,
    a.date DESC;

-- View: Scope health summary (last 7 days)
CREATE VIEW v_scope_health AS
WITH recent_metrics AS (
    SELECT
        scope_id,
        SUM(spend) as total_spend,
        SUM(impressions) as total_impressions,
        SUM(reach) as total_reach,
        SUM(leads) as total_leads,
        AVG(frequency) as avg_frequency
    FROM scope_daily_metrics
    WHERE date >= CURRENT_DATE - INTERVAL '7 days'
    GROUP BY scope_id
),
ad_counts AS (
    SELECT
        scope_id,
        COUNT(DISTINCT ad_id) as total_ads,
        COUNT(DISTINCT ad_id) FILTER (WHERE role = 'converter') as converter_count,
        COUNT(DISTINCT ad_id) FILTER (WHERE role = 'explorer') as explorer_count,
        COUNT(DISTINCT ad_id) FILTER (WHERE role = 'hybrid') as hybrid_count,
        COUNT(DISTINCT ad_id) FILTER (WHERE role = 'candidate_kill') as candidate_kill_count,
        BOOL_OR(monopoly_flag) as has_monopoly
    FROM v_latest_scorecard_7d
    GROUP BY scope_id
),
alert_counts AS (
    SELECT
        scope_id,
        COUNT(*) FILTER (WHERE alert_type = 'monopoly' AND acknowledged = FALSE) as monopoly_alerts,
        COUNT(*) FILTER (WHERE alert_type = 'saturation' AND acknowledged = FALSE) as saturation_alerts,
        COUNT(*) FILTER (WHERE alert_type = 'explorer_starvation' AND acknowledged = FALSE) as starvation_alerts
    FROM alerts
    WHERE date >= CURRENT_DATE - INTERVAL '3 days'
    GROUP BY scope_id
)
SELECT
    s.id as scope_id,
    s.name as scope_name,
    s.ad_account_id,
    s.scope_type,
    s.primary_kpi,
    s.kpi_target,
    COALESCE(rm.total_spend, 0) as spend_7d,
    COALESCE(rm.total_impressions, 0) as impressions_7d,
    COALESCE(rm.total_reach, 0) as reach_7d,
    COALESCE(rm.total_leads, 0) as leads_7d,
    COALESCE(rm.avg_frequency, 0) as frequency_7d,
    CASE WHEN rm.total_leads > 0 THEN rm.total_spend / rm.total_leads ELSE NULL END as cpl_7d,
    COALESCE(ac.total_ads, 0) as total_ads,
    COALESCE(ac.converter_count, 0) as converter_count,
    COALESCE(ac.explorer_count, 0) as explorer_count,
    COALESCE(ac.hybrid_count, 0) as hybrid_count,
    COALESCE(ac.candidate_kill_count, 0) as candidate_kill_count,
    COALESCE(ac.has_monopoly, FALSE) as has_monopoly,
    COALESCE(alc.monopoly_alerts, 0) > 0 as has_monopoly_alert,
    COALESCE(alc.saturation_alerts, 0) > 0 as has_saturation_alert,
    COALESCE(alc.starvation_alerts, 0) > 0 as has_starvation_alert
FROM scopes s
LEFT JOIN recent_metrics rm ON s.id = rm.scope_id
LEFT JOIN ad_counts ac ON s.id = ac.scope_id
LEFT JOIN alert_counts alc ON s.id = alc.scope_id;

-- ============================================
-- FUNCTIONS
-- ============================================

-- Function to compute CPL safely (handles division by zero)
CREATE OR REPLACE FUNCTION safe_cpl(spend NUMERIC, leads BIGINT)
RETURNS NUMERIC AS $$
BEGIN
    IF leads IS NULL OR leads = 0 THEN
        RETURN NULL;
    END IF;
    RETURN spend / leads;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Function to calculate impression share
CREATE OR REPLACE FUNCTION impression_share(ad_impressions BIGINT, scope_impressions BIGINT)
RETURNS NUMERIC AS $$
BEGIN
    IF scope_impressions IS NULL OR scope_impressions = 0 THEN
        RETURN 0;
    END IF;
    RETURN (ad_impressions::NUMERIC / scope_impressions::NUMERIC) * 100;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- ============================================
-- COMMENTS
-- ============================================

COMMENT ON TABLE ad_accounts IS 'Meta ad accounts being tracked';
COMMENT ON TABLE campaigns IS 'Campaigns within ad accounts';
COMMENT ON TABLE adsets IS 'Ad sets within campaigns (optional for v1)';
COMMENT ON TABLE ads IS 'Individual ads being tracked';
COMMENT ON TABLE scopes IS 'User-defined groupings of campaigns with shared intent';
COMMENT ON TABLE scope_campaigns IS 'Many-to-many relationship between scopes and campaigns';
COMMENT ON TABLE ad_daily_metrics IS 'Raw daily performance metrics per ad per scope';
COMMENT ON TABLE scope_daily_metrics IS 'API-deduped daily metrics per scope (reach is not summed)';
COMMENT ON TABLE ad_scorecard IS 'Computed Converter/Explorer scores and roles';
COMMENT ON TABLE alerts IS 'Triggered alerts for monopoly, saturation, etc.';

COMMENT ON COLUMN ad_daily_metrics.reach IS 'Daily unique reach - non-additive across ads';
COMMENT ON COLUMN scope_daily_metrics.reach IS 'API-deduped scope reach - cannot be derived by summing ad reach';
COMMENT ON COLUMN ad_scorecard.converter_score IS 'Score 0-10 based on volume, efficiency, stability';
COMMENT ON COLUMN ad_scorecard.explorer_score IS 'Score 0-10 based on reach contribution, frequency, delivery access';
COMMENT ON COLUMN ad_scorecard.role IS 'Assigned role: converter, explorer, hybrid, or candidate_kill';

import { createServiceClient } from '@/lib/supabase/server'
import { format, subDays, parseISO } from 'date-fns'
import type { AlertType, AlertSeverity } from '@/types'

interface AlertConfig {
  monopolyThreshold: number // Impression share % (default 70)
  saturationReachDecline: number // % decline (default 10)
  saturationFrequencyIncrease: number // % increase (default 10)
  explorerStarvationThreshold: number // Combined explorer impression share % (default 5)
  dataDelayThresholdDays: number // Days without data before alerting (default 2)
}

const DEFAULT_CONFIG: AlertConfig = {
  monopolyThreshold: 70,
  saturationReachDecline: 10,
  saturationFrequencyIncrease: 10,
  explorerStarvationThreshold: 5,
  dataDelayThresholdDays: 2,
}

interface GenerateAlertsResult {
  generated: number
  errors: string[]
  alerts: Array<{
    type: AlertType
    severity: AlertSeverity
    message: string
  }>
}

/**
 * Generate alerts for a scope based on current conditions.
 */
export async function generateAlerts(
  scopeId: string,
  alertDate?: string,
  config: Partial<AlertConfig> = {}
): Promise<GenerateAlertsResult> {
  const supabase = createServiceClient()
  const effectiveConfig = { ...DEFAULT_CONFIG, ...config }
  const effectiveDate = alertDate || format(subDays(new Date(), 1), 'yyyy-MM-dd')

  const alerts: Array<{
    type: AlertType
    severity: AlertSeverity
    message: string
    metadata?: Record<string, unknown>
  }> = []
  const errors: string[] = []

  // Check for monopoly
  try {
    const monopolyAlert = await checkMonopoly(supabase, scopeId, effectiveDate, effectiveConfig)
    if (monopolyAlert) alerts.push(monopolyAlert)
  } catch (error) {
    errors.push(`Monopoly check: ${error instanceof Error ? error.message : String(error)}`)
  }

  // Check for saturation
  try {
    const saturationAlert = await checkSaturation(supabase, scopeId, effectiveDate, effectiveConfig)
    if (saturationAlert) alerts.push(saturationAlert)
  } catch (error) {
    errors.push(`Saturation check: ${error instanceof Error ? error.message : String(error)}`)
  }

  // Check for explorer starvation
  try {
    const starvationAlert = await checkExplorerStarvation(supabase, scopeId, effectiveDate, effectiveConfig)
    if (starvationAlert) alerts.push(starvationAlert)
  } catch (error) {
    errors.push(`Starvation check: ${error instanceof Error ? error.message : String(error)}`)
  }

  // Check for data delay
  try {
    const dataDelayAlert = await checkDataDelay(supabase, scopeId, effectiveDate, effectiveConfig)
    if (dataDelayAlert) alerts.push(dataDelayAlert)
  } catch (error) {
    errors.push(`Data delay check: ${error instanceof Error ? error.message : String(error)}`)
  }

  // Insert alerts into database
  let generated = 0
  for (const alert of alerts) {
    // Check if similar alert already exists for this date
    const { data: existing } = await supabase
      .from('alerts')
      .select('id')
      .eq('scope_id', scopeId)
      .eq('date', effectiveDate)
      .eq('alert_type', alert.type)
      .single() as { data: { id: string } | null }

    if (existing) {
      // Update existing alert
      const { error } = await (supabase.from('alerts') as any).update({
        severity: alert.severity,
        message: alert.message,
        metadata: alert.metadata || null,
      }).eq('id', existing.id)

      if (error) {
        errors.push(`Update ${alert.type}: ${(error as any).message}`)
      } else {
        generated++
      }
    } else {
      // Insert new alert
      const { error } = await (supabase.from('alerts') as any).insert({
        scope_id: scopeId,
        date: effectiveDate,
        alert_type: alert.type,
        severity: alert.severity,
        message: alert.message,
        metadata: alert.metadata || null,
      })

      if (error) {
        errors.push(`Insert ${alert.type}: ${(error as any).message}`)
      } else {
        generated++
      }
    }
  }

  return {
    generated,
    errors,
    alerts: alerts.map(a => ({ type: a.type, severity: a.severity, message: a.message })),
  }
}

async function checkMonopoly(
  supabase: ReturnType<typeof createServiceClient>,
  scopeId: string,
  date: string,
  config: AlertConfig
): Promise<{ type: AlertType; severity: AlertSeverity; message: string; metadata: Record<string, unknown> } | null> {
  // Get last 3 days of ad metrics
  const startDate = format(subDays(parseISO(date), 2), 'yyyy-MM-dd')

  type AdMetricRow = { ad_id: string; impressions: number; ads: { name: string } }
  const { data: metrics } = await supabase
    .from('ad_daily_metrics')
    .select(`
      ad_id,
      impressions,
      ads!inner (
        name
      )
    `)
    .eq('scope_id', scopeId)
    .gte('date', startDate)
    .lte('date', date) as { data: AdMetricRow[] | null }

  if (!metrics || metrics.length === 0) return null

  // Aggregate impressions by ad
  const adImpressions = new Map<string, { name: string; impressions: number }>()
  let totalImpressions = 0

  for (const row of metrics) {
    const existing = adImpressions.get(row.ad_id) || {
      name: (row.ads as { name: string }).name,
      impressions: 0,
    }
    existing.impressions += row.impressions || 0
    totalImpressions += row.impressions || 0
    adImpressions.set(row.ad_id, existing)
  }

  if (totalImpressions === 0) return null

  // Find if any ad has > threshold
  for (const [adId, data] of adImpressions) {
    const share = (data.impressions / totalImpressions) * 100

    if (share > config.monopolyThreshold) {
      return {
        type: 'monopoly',
        severity: 'high',
        message: `"${data.name}" is monopolizing delivery with ${share.toFixed(1)}% of impressions (3d). Explorers may be starved.`,
        metadata: {
          ad_id: adId,
          ad_name: data.name,
          impression_share: share,
          threshold: config.monopolyThreshold,
        },
      }
    }
  }

  return null
}

async function checkSaturation(
  supabase: ReturnType<typeof createServiceClient>,
  scopeId: string,
  date: string,
  config: AlertConfig
): Promise<{ type: AlertType; severity: AlertSeverity; message: string; metadata: Record<string, unknown> } | null> {
  // Compare last 7 days vs previous 7 days
  const recentEnd = date
  const recentStart = format(subDays(parseISO(date), 6), 'yyyy-MM-dd')
  const previousEnd = format(subDays(parseISO(recentStart), 1), 'yyyy-MM-dd')
  const previousStart = format(subDays(parseISO(previousEnd), 6), 'yyyy-MM-dd')

  type ReachFrequencyRow = { reach: number; frequency: number | null }

  const { data: recentData } = await supabase
    .from('scope_daily_metrics')
    .select('reach, frequency')
    .eq('scope_id', scopeId)
    .gte('date', recentStart)
    .lte('date', recentEnd) as { data: ReachFrequencyRow[] | null }

  const { data: previousData } = await supabase
    .from('scope_daily_metrics')
    .select('reach, frequency')
    .eq('scope_id', scopeId)
    .gte('date', previousStart)
    .lte('date', previousEnd) as { data: ReachFrequencyRow[] | null }

  if (!recentData?.length || !previousData?.length) return null

  const recentAvgReach = recentData.reduce((sum, r) => sum + (r.reach || 0), 0) / recentData.length
  const previousAvgReach = previousData.reduce((sum, r) => sum + (r.reach || 0), 0) / previousData.length

  const recentFreq = recentData.filter(r => r.frequency).map(r => r.frequency!)
  const previousFreq = previousData.filter(r => r.frequency).map(r => r.frequency!)

  const recentAvgFreq = recentFreq.length > 0 ? recentFreq.reduce((a, b) => a + b, 0) / recentFreq.length : 0
  const previousAvgFreq = previousFreq.length > 0 ? previousFreq.reduce((a, b) => a + b, 0) / previousFreq.length : 0

  if (previousAvgReach === 0 || previousAvgFreq === 0) return null

  const reachChange = ((recentAvgReach - previousAvgReach) / previousAvgReach) * 100
  const freqChange = ((recentAvgFreq - previousAvgFreq) / previousAvgFreq) * 100

  // Saturation = reach declining AND frequency rising
  const reachDeclining = reachChange < -config.saturationReachDecline
  const frequencyRising = freqChange > config.saturationFrequencyIncrease

  if (reachDeclining && frequencyRising) {
    return {
      type: 'saturation',
      severity: 'high',
      message: `Saturation detected: reach down ${Math.abs(reachChange).toFixed(1)}% while frequency up ${freqChange.toFixed(1)}% WoW. Protect explorers and add new creatives.`,
      metadata: {
        reach_change_pct: reachChange,
        frequency_change_pct: freqChange,
        recent_avg_reach: recentAvgReach,
        previous_avg_reach: previousAvgReach,
        recent_avg_frequency: recentAvgFreq,
        previous_avg_frequency: previousAvgFreq,
      },
    }
  }

  return null
}

async function checkExplorerStarvation(
  supabase: ReturnType<typeof createServiceClient>,
  scopeId: string,
  date: string,
  config: AlertConfig
): Promise<{ type: AlertType; severity: AlertSeverity; message: string; metadata: Record<string, unknown> } | null> {
  // Get latest scorecards
  type ScorecardRow = { ad_id: string; role: string }
  const { data: scorecards } = await supabase
    .from('ad_scorecard')
    .select('ad_id, role')
    .eq('scope_id', scopeId)
    .eq('window_days', 7)
    .order('window_end_date', { ascending: false })
    .limit(100) as { data: ScorecardRow[] | null }

  if (!scorecards || scorecards.length === 0) return null

  // Get unique ad IDs with their latest roles
  const latestRoles = new Map<string, string>()
  for (const sc of scorecards) {
    if (!latestRoles.has(sc.ad_id)) {
      latestRoles.set(sc.ad_id, sc.role)
    }
  }

  const explorerIds = Array.from(latestRoles.entries())
    .filter(([, role]) => role === 'explorer')
    .map(([id]) => id)

  if (explorerIds.length === 0) return null

  // Get impression share for explorers
  const startDate = format(subDays(parseISO(date), 6), 'yyyy-MM-dd')

  type ImpressionsRow = { impressions: number }
  const { data: explorerMetrics } = await supabase
    .from('ad_daily_metrics')
    .select('impressions')
    .eq('scope_id', scopeId)
    .in('ad_id', explorerIds)
    .gte('date', startDate)
    .lte('date', date) as { data: ImpressionsRow[] | null }

  const { data: allMetrics } = await supabase
    .from('ad_daily_metrics')
    .select('impressions')
    .eq('scope_id', scopeId)
    .gte('date', startDate)
    .lte('date', date) as { data: ImpressionsRow[] | null }

  if (!explorerMetrics || !allMetrics) return null

  const explorerImpressions = explorerMetrics.reduce((sum, m) => sum + (m.impressions || 0), 0)
  const totalImpressions = allMetrics.reduce((sum, m) => sum + (m.impressions || 0), 0)

  if (totalImpressions === 0) return null

  const explorerShare = (explorerImpressions / totalImpressions) * 100

  if (explorerShare < config.explorerStarvationThreshold) {
    return {
      type: 'explorer_starvation',
      severity: 'medium',
      message: `Explorer ads receiving only ${explorerShare.toFixed(1)}% of impressions. Creative testing may be stalled. Consider isolating explorers or increasing their budgets.`,
      metadata: {
        explorer_count: explorerIds.length,
        explorer_impression_share: explorerShare,
        threshold: config.explorerStarvationThreshold,
      },
    }
  }

  return null
}

async function checkDataDelay(
  supabase: ReturnType<typeof createServiceClient>,
  scopeId: string,
  date: string,
  config: AlertConfig
): Promise<{ type: AlertType; severity: AlertSeverity; message: string; metadata: Record<string, unknown> } | null> {
  // Check when we last received scope metrics
  const { data: latestMetric } = await supabase
    .from('scope_daily_metrics')
    .select('date')
    .eq('scope_id', scopeId)
    .order('date', { ascending: false })
    .limit(1)
    .single() as { data: { date: string } | null }

  if (!latestMetric) {
    return {
      type: 'data_delay',
      severity: 'low',
      message: 'No metrics data found for this scope. Ensure the pipeline is running correctly.',
      metadata: {
        expected_date: date,
        last_data_date: null,
      },
    }
  }

  const expectedDate = parseISO(date)
  const lastDataDate = parseISO(latestMetric.date)
  const daysDiff = Math.floor((expectedDate.getTime() - lastDataDate.getTime()) / (1000 * 60 * 60 * 24))

  if (daysDiff > config.dataDelayThresholdDays) {
    return {
      type: 'data_delay',
      severity: 'low',
      message: `Metrics data is ${daysDiff} days behind. Last data: ${latestMetric.date}. Check pipeline health.`,
      metadata: {
        expected_date: date,
        last_data_date: latestMetric.date,
        days_behind: daysDiff,
        threshold: config.dataDelayThresholdDays,
      },
    }
  }

  return null
}

/**
 * Generate alerts for all scopes in an account.
 */
export async function generateAllAlerts(
  adAccountId: string,
  alertDate?: string
): Promise<Map<string, GenerateAlertsResult>> {
  const supabase = createServiceClient()
  const results = new Map<string, GenerateAlertsResult>()

  type ScopeRow = { id: string; name: string }
  const { data: scopes, error } = await supabase
    .from('scopes')
    .select('id, name')
    .eq('ad_account_id', adAccountId) as { data: ScopeRow[] | null; error: { message: string } | null }

  if (error || !scopes) {
    throw new Error(`Failed to get scopes: ${error?.message}`)
  }

  for (const scope of scopes) {
    try {
      const result = await generateAlerts(scope.id, alertDate)
      results.set(scope.id, result)
    } catch (error) {
      results.set(scope.id, {
        generated: 0,
        errors: [error instanceof Error ? error.message : String(error)],
        alerts: [],
      })
    }
  }

  return results
}

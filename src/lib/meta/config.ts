// Meta Marketing API Configuration

export const META_API_VERSION = 'v21.0'
export const META_API_BASE_URL = `https://graph.facebook.com/${META_API_VERSION}`

// API rate limits (per hour)
export const RATE_LIMITS = {
  CALLS_PER_HOUR: 200, // Conservative limit for Marketing API
  UNIQUE_METRIC_CALLS_PER_HOUR: 100, // Unique metrics like reach are more expensive
}

// Retry configuration
export const RETRY_CONFIG = {
  MAX_RETRIES: 3,
  INITIAL_DELAY_MS: 1000,
  MAX_DELAY_MS: 30000,
  BACKOFF_MULTIPLIER: 2,
}

// Insight fields to fetch
export const AD_INSIGHT_FIELDS = [
  'ad_id',
  'ad_name',
  'spend',
  'impressions',
  'reach',
  'frequency',
  'actions',
] as const

export const CAMPAIGN_INSIGHT_FIELDS = [
  'campaign_id',
  'campaign_name',
  'spend',
  'impressions',
  'reach',
  'frequency',
  'actions',
] as const

// Action types we care about
export const LEAD_ACTION_TYPES = [
  'lead',
  'onsite_conversion.lead_grouped',
  'offsite_conversion.fb_pixel_lead',
] as const

// Date range limits
export const DATE_RANGE_LIMITS = {
  MAX_DAYS_PER_REQUEST: 31,
  DEFAULT_BACKFILL_DAYS: 7,
  MAX_BACKFILL_DAYS: 14,
}

// Campaign objectives we care about
export const LEADGEN_OBJECTIVES = [
  'LEAD_GENERATION',
  'OUTCOME_LEADS',
] as const

export const PURCHASE_OBJECTIVES = [
  'CONVERSIONS',
  'OUTCOME_SALES',
  'PRODUCT_CATALOG_SALES',
] as const

// Destination types
export type MetaDestinationType = 'WEBSITE' | 'APP' | 'MESSENGER' | 'INSTAGRAM_DIRECT' | 'ON_AD' | 'PHONE_CALL'

export const INSTANT_FORM_DESTINATIONS: MetaDestinationType[] = ['ON_AD']
export const WEBSITE_DESTINATIONS: MetaDestinationType[] = ['WEBSITE']

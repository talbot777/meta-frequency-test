// Meta Marketing API Response Types

export interface MetaApiError {
  message: string
  type: string
  code: number
  error_subcode?: number
  fbtrace_id?: string
}

export interface MetaApiResponse<T> {
  data: T[]
  paging?: {
    cursors?: {
      before: string
      after: string
    }
    next?: string
    previous?: string
  }
  error?: MetaApiError
}

export interface MetaAdAccount {
  id: string
  account_id: string
  name: string
  timezone_name: string
  currency: string
  account_status: number
}

export interface MetaCampaign {
  id: string
  name: string
  status: string
  objective: string
  special_ad_categories?: string[]
  created_time: string
  updated_time: string
}

export interface MetaAdSet {
  id: string
  name: string
  status: string
  campaign_id: string
  optimization_goal?: string
  destination_type?: string
  promoted_object?: {
    custom_event_type?: string
    pixel_id?: string
    application_id?: string
  }
  created_time: string
  updated_time: string
}

export interface MetaAd {
  id: string
  name: string
  status: string
  campaign_id: string
  adset_id: string
  creative?: {
    id: string
    object_type?: string
  }
  created_time: string
  updated_time: string
}

export interface MetaAction {
  action_type: string
  value: string
  '1d_click'?: string
  '7d_click'?: string
  '28d_click'?: string
  '1d_view'?: string
}

export interface MetaInsight {
  ad_id?: string
  ad_name?: string
  campaign_id?: string
  campaign_name?: string
  adset_id?: string
  adset_name?: string
  date_start: string
  date_stop: string
  spend: string
  impressions: string
  reach: string
  frequency?: string
  actions?: MetaAction[]
}

export interface MetaInsightsResponse {
  data: MetaInsight[]
  paging?: {
    cursors?: {
      before: string
      after: string
    }
    next?: string
  }
}

// Campaign metadata for scope suggestions
export interface CampaignMetadata {
  campaignId: string
  objective: string | null
  optimizationGoal: string | null
  destinationType: string | null
  conversionEvent: string | null
}

// Parsed daily metrics
export interface ParsedDailyMetrics {
  objectId: string
  objectName: string
  date: string
  spend: number
  impressions: number
  reach: number
  leads: number
  frequency: number | null
}

export * from './database'

// Role types
export type AdRole = 'converter' | 'explorer' | 'hybrid' | 'candidate_kill'

// Alert types
export type AlertType = 'monopoly' | 'saturation' | 'explorer_starvation' | 'data_delay'
export type AlertSeverity = 'low' | 'medium' | 'high'

// Scope types
export type ScopeType = 'leadgen' | 'purchase' | 'awareness' | 'custom'
export type KpiType = 'cpl' | 'cpa' | 'roas'

// Destination types
export type DestinationType = 'instant_form' | 'website' | 'app' | 'unknown'

// Creative types
export type CreativeType = 'image' | 'video' | 'carousel' | 'unknown'

// Computed metrics for UI
export interface AdMetricsComputed {
  adId: string
  adName: string
  campaignId: string
  campaignName: string
  status: string
  creativeType: string | null
  // 3d window
  spend3d: number
  leads3d: number
  cpl3d: number | null
  impressions3d: number
  reach3d: number
  // 7d window
  spend7d: number
  leads7d: number
  cpl7d: number | null
  impressions7d: number
  reach7d: number
  avgDailyReach7d: number
  // Scores
  converterScore: number
  explorerScore: number
  role: AdRole
  // Shares
  impressionShare7d: number
  // Flags
  monopolyFlag: boolean
  starvedFlag: boolean
  saturationContext: boolean
}

// Scope health summary
export interface ScopeHealth {
  scopeId: string
  scopeName: string
  // Current metrics
  reach7d: number
  leads7d: number
  spend7d: number
  cpl7d: number | null
  frequency7d: number | null
  // Trends
  reachTrend: 'up' | 'down' | 'flat'
  frequencyTrend: 'up' | 'down' | 'flat'
  isSaturating: boolean
  // Counts
  activeAds: number
  converterCount: number
  explorerCount: number
  candidateKillCount: number
  // Alerts
  hasMonopoly: boolean
  hasExplorerStarvation: boolean
}

// Scope auto-suggestion
export interface ScopeSuggestion {
  campaignIds: string[]
  campaignNames: string[]
  suggestedName: string
  scopeType: ScopeType
  confidence: number
  reasons: string[]
}

// Chart data types
export interface DailyMetricPoint {
  date: string
  value: number
}

export interface ReachTrendData {
  daily: DailyMetricPoint[]
  sevenDayAvg: DailyMetricPoint[]
}

export interface LeadsTrendData {
  daily: DailyMetricPoint[]
  sevenDayAvg: DailyMetricPoint[]
}

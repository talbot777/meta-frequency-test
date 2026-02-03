import { createServiceClient } from '@/lib/supabase/server'
import { format, subDays, parseISO } from 'date-fns'
import type { AdRole } from '@/types'

interface AdMetricsWindow {
  adId: string
  adName: string
  spend: number
  leads: number
  cpl: number | null
  impressions: number
  reach: number
  avgDailyReach: number
  frequency: number | null
}

interface ScopeMetricsWindow {
  spend: number
  impressions: number
  reach: number
  leads: number
  frequency: number | null
  avgDailyReach: number
}

interface ScorecardInput {
  ad: AdMetricsWindow
  scopeMetrics: ScopeMetricsWindow
  kpiTarget: number | null
  allAdsInWindow: AdMetricsWindow[]
  isSaturationContext: boolean
}

interface ComputedScorecard {
  adId: string
  converterScore: number
  explorerScore: number
  role: AdRole
  monopolyFlag: boolean
  impressionShare: number
}

interface ComputeResult {
  computed: number
  errors: string[]
  windowEndDate: string
  windowDays: number
}

/**
 * Compute scorecards for all ads in a scope for a given window.
 */
export async function computeScorecards(
  scopeId: string,
  windowEndDate?: string,
  windowDays: 3 | 7 = 7
): Promise<ComputeResult> {
  const supabase = createServiceClient()
  const errors: string[] = []
  let computed = 0

  // Determine date range
  const endDate = windowEndDate || format(subDays(new Date(), 1), 'yyyy-MM-dd')
  const startDate = format(subDays(parseISO(endDate), windowDays - 1), 'yyyy-MM-dd')

  // Get scope info and KPI target
  const { data: scope, error: scopeError } = await supabase
    .from('scopes')
    .select('id, kpi_target, primary_kpi')
    .eq('id', scopeId)
    .single() as { data: { id: string; kpi_target: number | null; primary_kpi: string } | null; error: unknown }

  if (scopeError || !scope) {
    throw new Error(`Scope not found: ${String(scopeError)}`)
  }

  // Get aggregated scope metrics for the window
  const scopeMetrics = await getScopeWindowMetrics(supabase, scopeId, startDate, endDate, windowDays)

  // Get aggregated ad metrics for the window
  const adMetrics = await getAdWindowMetrics(supabase, scopeId, startDate, endDate, windowDays)

  if (adMetrics.length === 0) {
    return {
      computed: 0,
      errors: ['No ad metrics found for window'],
      windowEndDate: endDate,
      windowDays,
    }
  }

  // Check for saturation context
  const isSaturationContext = await checkSaturationContext(supabase, scopeId, endDate)

  // Compute scorecard for each ad
  for (const ad of adMetrics) {
    try {
      const scorecard = computeAdScorecard({
        ad,
        scopeMetrics,
        kpiTarget: scope.kpi_target,
        allAdsInWindow: adMetrics,
        isSaturationContext,
      })

      // Upsert the scorecard
      const { error } = await (supabase.from('ad_scorecard') as any).upsert(
        {
          ad_id: ad.adId,
          scope_id: scopeId,
          window_end_date: endDate,
          window_days: windowDays,
          converter_score: scorecard.converterScore,
          explorer_score: scorecard.explorerScore,
          role: scorecard.role,
          monopoly_flag: scorecard.monopolyFlag,
          saturation_context: isSaturationContext,
        },
        {
          onConflict: 'ad_id,scope_id,window_end_date,window_days',
        }
      )

      if (error) {
        errors.push(`Ad ${ad.adId}: ${(error as any).message}`)
      } else {
        computed++
      }
    } catch (error) {
      errors.push(`Ad ${ad.adId}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return {
    computed,
    errors,
    windowEndDate: endDate,
    windowDays,
  }
}

async function getScopeWindowMetrics(
  supabase: ReturnType<typeof createServiceClient>,
  scopeId: string,
  startDate: string,
  endDate: string,
  windowDays: number
): Promise<ScopeMetricsWindow> {
  type ScopeDailyMetricRow = { spend: number; impressions: number; reach: number; leads: number; frequency: number | null }
  const { data, error } = await supabase
    .from('scope_daily_metrics')
    .select('spend, impressions, reach, leads, frequency')
    .eq('scope_id', scopeId)
    .gte('date', startDate)
    .lte('date', endDate) as { data: ScopeDailyMetricRow[] | null; error: unknown }

  if (error || !data || data.length === 0) {
    return {
      spend: 0,
      impressions: 0,
      reach: 0,
      leads: 0,
      frequency: null,
      avgDailyReach: 0,
    }
  }

  const totals = data.reduce(
    (acc, row) => ({
      spend: acc.spend + (row.spend || 0),
      impressions: acc.impressions + (row.impressions || 0),
      reach: acc.reach + (row.reach || 0), // Note: This is sum of daily reach, not deduped
      leads: acc.leads + (row.leads || 0),
      frequencySum: acc.frequencySum + (row.frequency || 0),
      frequencyCount: acc.frequencyCount + (row.frequency ? 1 : 0),
    }),
    { spend: 0, impressions: 0, reach: 0, leads: 0, frequencySum: 0, frequencyCount: 0 }
  )

  return {
    spend: totals.spend,
    impressions: totals.impressions,
    reach: totals.reach,
    leads: totals.leads,
    frequency: totals.frequencyCount > 0 ? totals.frequencySum / totals.frequencyCount : null,
    avgDailyReach: data.length > 0 ? totals.reach / data.length : 0,
  }
}

async function getAdWindowMetrics(
  supabase: ReturnType<typeof createServiceClient>,
  scopeId: string,
  startDate: string,
  endDate: string,
  windowDays: number
): Promise<AdMetricsWindow[]> {
  type AdDailyMetricRow = {
    ad_id: string
    spend: number
    impressions: number
    reach: number
    leads: number
    frequency: number | null
    ads: { id: string; name: string }
  }
  const { data, error } = await supabase
    .from('ad_daily_metrics')
    .select(`
      ad_id,
      spend,
      impressions,
      reach,
      leads,
      frequency,
      ads!inner (
        id,
        name
      )
    `)
    .eq('scope_id', scopeId)
    .gte('date', startDate)
    .lte('date', endDate) as { data: AdDailyMetricRow[] | null; error: unknown }

  if (error || !data) {
    return []
  }

  // Group by ad and aggregate
  const adMap = new Map<string, {
    adName: string
    spend: number
    impressions: number
    reach: number
    leads: number
    frequencySum: number
    frequencyCount: number
    dayCount: number
  }>()

  for (const row of data) {
    const adId = row.ad_id
    const existing = adMap.get(adId) || {
      adName: (row.ads as { name: string }).name,
      spend: 0,
      impressions: 0,
      reach: 0,
      leads: 0,
      frequencySum: 0,
      frequencyCount: 0,
      dayCount: 0,
    }

    existing.spend += row.spend || 0
    existing.impressions += row.impressions || 0
    existing.reach += row.reach || 0
    existing.leads += row.leads || 0
    if (row.frequency) {
      existing.frequencySum += row.frequency
      existing.frequencyCount++
    }
    existing.dayCount++

    adMap.set(adId, existing)
  }

  return Array.from(adMap.entries()).map(([adId, data]) => ({
    adId,
    adName: data.adName,
    spend: data.spend,
    leads: data.leads,
    cpl: data.leads > 0 ? data.spend / data.leads : null,
    impressions: data.impressions,
    reach: data.reach,
    avgDailyReach: data.dayCount > 0 ? data.reach / data.dayCount : 0,
    frequency: data.frequencyCount > 0 ? data.frequencySum / data.frequencyCount : null,
  }))
}

async function checkSaturationContext(
  supabase: ReturnType<typeof createServiceClient>,
  scopeId: string,
  endDate: string
): Promise<boolean> {
  // Compare last 7 days to previous 7 days
  const recentEnd = endDate
  const recentStart = format(subDays(parseISO(endDate), 6), 'yyyy-MM-dd')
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

  if (!recentData?.length || !previousData?.length) {
    return false
  }

  const recentAvgReach = recentData.reduce((sum, r) => sum + (r.reach || 0), 0) / recentData.length
  const previousAvgReach = previousData.reduce((sum, r) => sum + (r.reach || 0), 0) / previousData.length

  const recentFreq = recentData.filter(r => r.frequency).map(r => r.frequency!)
  const previousFreq = previousData.filter(r => r.frequency).map(r => r.frequency!)

  const recentAvgFreq = recentFreq.length > 0 ? recentFreq.reduce((a, b) => a + b, 0) / recentFreq.length : 0
  const previousAvgFreq = previousFreq.length > 0 ? previousFreq.reduce((a, b) => a + b, 0) / previousFreq.length : 0

  // Saturation = reach declining AND frequency rising
  const reachDeclining = previousAvgReach > 0 && (recentAvgReach / previousAvgReach) < 0.9 // 10% decline
  const frequencyRising = previousAvgFreq > 0 && (recentAvgFreq / previousAvgFreq) > 1.1 // 10% increase

  return reachDeclining && frequencyRising
}

function computeAdScorecard(input: ScorecardInput): ComputedScorecard {
  const { ad, scopeMetrics, kpiTarget, allAdsInWindow, isSaturationContext } = input

  // Calculate impression share
  const impressionShare = scopeMetrics.impressions > 0
    ? (ad.impressions / scopeMetrics.impressions) * 100
    : 0

  // Check for monopoly (>70% impressions)
  const monopolyFlag = impressionShare > 70

  // Compute Converter Score (0-10)
  const converterScore = computeConverterScore(ad, kpiTarget)

  // Compute Explorer Score (0-10)
  const explorerScore = computeExplorerScore(ad, scopeMetrics, allAdsInWindow, impressionShare)

  // Determine role
  const role = determineRole(converterScore, explorerScore)

  return {
    adId: ad.adId,
    converterScore,
    explorerScore,
    role,
    monopolyFlag,
    impressionShare,
  }
}

function computeConverterScore(ad: AdMetricsWindow, kpiTarget: number | null): number {
  let score = 0

  // Volume (0-4): Based on 7d lead count
  if (ad.leads >= 5) {
    score += 4
  } else if (ad.leads >= 2) {
    score += 2
  }
  // 0-1 leads = 0 points

  // Efficiency vs KPI (0-4)
  if (kpiTarget && kpiTarget > 0 && ad.cpl !== null) {
    if (ad.cpl <= kpiTarget) {
      score += 4
    } else if (ad.cpl <= kpiTarget * 1.25) {
      score += 2
    }
    // > KPI * 1.25 or no leads = 0 points
  } else if (ad.leads > 0) {
    // No KPI target set, give partial credit for having leads
    score += 2
  }

  // Stability (0-2): Would need 3d vs 7d CPL comparison
  // For now, we'll give a score based on whether CPL exists
  if (ad.cpl !== null && ad.leads >= 2) {
    score += 2 // Stable enough to have meaningful CPL
  }

  return Math.min(10, score)
}

function computeExplorerScore(
  ad: AdMetricsWindow,
  scopeMetrics: ScopeMetricsWindow,
  allAds: AdMetricsWindow[],
  impressionShare: number
): number {
  let score = 0

  // Reach contribution (0-4): Rank by average daily reach
  const sortedByReach = [...allAds].sort((a, b) => b.avgDailyReach - a.avgDailyReach)
  const rank = sortedByReach.findIndex(a => a.adId === ad.adId)
  const percentile = rank / sortedByReach.length

  if (percentile <= 0.3) {
    score += 4 // Top 30%
  } else if (percentile <= 0.7) {
    score += 2 // Middle 40%
  }
  // Bottom 30% = 0 points

  // Frequency behavior (0-3)
  // Compare ad frequency to scope average
  if (ad.frequency !== null && scopeMetrics.frequency !== null && scopeMetrics.frequency > 0) {
    const freqRatio = ad.frequency / scopeMetrics.frequency
    if (freqRatio <= 1.0) {
      score += 3 // Flat or lower than scope avg
    } else if (freqRatio <= 1.2) {
      score += 1 // Slightly rising
    }
    // Rising faster = 0 points
  } else {
    score += 1 // No frequency data, neutral score
  }

  // Delivery access (0-3): Based on impression share
  if (impressionShare >= 10 && impressionShare <= 40) {
    score += 3 // Healthy exploration range
  } else if (impressionShare >= 5 && impressionShare < 10) {
    score += 2 // Getting some delivery
  } else if (impressionShare > 40 && impressionShare <= 70) {
    score += 1 // High but not monopoly
  }
  // <5% (starved) or >70% (monopoly) = 0 points

  return Math.min(10, score)
}

function determineRole(converterScore: number, explorerScore: number): AdRole {
  // Converter if converter_score >= 7
  if (converterScore >= 7) {
    return 'converter'
  }

  // Explorer if explorer_score >= 6 (and not a converter)
  if (explorerScore >= 6) {
    return 'explorer'
  }

  // Hybrid if both >= 5
  if (converterScore >= 5 && explorerScore >= 5) {
    return 'hybrid'
  }

  // Otherwise candidate for kill
  return 'candidate_kill'
}

/**
 * Compute scorecards for both 3d and 7d windows.
 */
export async function computeAllScorecards(
  scopeId: string,
  windowEndDate?: string
): Promise<{ sevenDay: ComputeResult; threeDay: ComputeResult }> {
  const sevenDay = await computeScorecards(scopeId, windowEndDate, 7)
  const threeDay = await computeScorecards(scopeId, windowEndDate, 3)

  return { sevenDay, threeDay }
}

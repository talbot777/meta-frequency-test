import { createServiceClient } from '@/lib/supabase/server'
import { getMetaClient } from '@/lib/meta/client'
import { format, subDays, parseISO } from 'date-fns'
import { DATE_RANGE_LIMITS } from '@/lib/meta/config'

interface SyncMetricsResult {
  synced: number
  errors: string[]
  dateRange: { start: string; end: string }
}

/**
 * Sync ad-level daily metrics for a specific scope.
 * This pulls metrics for all ads belonging to campaigns in the scope.
 */
export async function syncAdDailyMetrics(
  scopeId: string,
  dateStart?: string,
  dateEnd?: string,
  backfillDays: number = DATE_RANGE_LIMITS.DEFAULT_BACKFILL_DAYS
): Promise<SyncMetricsResult> {
  const supabase = createServiceClient()
  const metaClient = getMetaClient()

  const errors: string[] = []
  let synced = 0

  // Get the scope and its campaigns
  type ScopeWithRelations = {
    id: string
    ad_account_id: string
    ad_accounts: { meta_ad_account_id: string; timezone: string }
    scope_campaigns: Array<{ campaign_id: string; campaigns: { meta_campaign_id: string } | null }>
  }
  const { data: scope, error: scopeError } = await supabase
    .from('scopes')
    .select(`
      id,
      ad_account_id,
      ad_accounts!inner (
        meta_ad_account_id,
        timezone
      ),
      scope_campaigns (
        campaign_id,
        campaigns (
          meta_campaign_id
        )
      )
    `)
    .eq('id', scopeId)
    .single() as { data: ScopeWithRelations | null; error: { message: string } | null }

  if (scopeError || !scope) {
    throw new Error(`Scope not found: ${scopeError?.message}`)
  }

  const adAccount = scope.ad_accounts as { meta_ad_account_id: string; timezone: string }
  const metaAdAccountId = adAccount.meta_ad_account_id

  // Determine date range (default to yesterday + backfill)
  const now = new Date()
  const effectiveEndDate = dateEnd || format(subDays(now, 1), 'yyyy-MM-dd')
  const effectiveStartDate = dateStart || format(subDays(parseISO(effectiveEndDate), backfillDays - 1), 'yyyy-MM-dd')

  // Get all ads that belong to campaigns in this scope
  const campaignIds = scope.scope_campaigns
    .map((sc: { campaigns: { meta_campaign_id: string } | null }) => sc.campaigns?.meta_campaign_id)
    .filter(Boolean)

  if (campaignIds.length === 0) {
    return {
      synced: 0,
      errors: ['No campaigns in scope'],
      dateRange: { start: effectiveStartDate, end: effectiveEndDate },
    }
  }

  // Fetch ad insights from Meta
  const insights = await metaClient.getAdInsights(
    metaAdAccountId,
    effectiveStartDate,
    effectiveEndDate
  )

  // Get mapping of meta_ad_id to internal ad_id
  type CampaignIdRow = { id: string }
  const campaignsResult = await supabase
    .from('campaigns')
    .select('id')
    .in('meta_campaign_id', campaignIds) as { data: CampaignIdRow[] | null }

  type AdRow = { id: string; meta_ad_id: string; campaign_id: string }
  const { data: ads } = await supabase
    .from('ads')
    .select('id, meta_ad_id, campaign_id')
    .in('campaign_id', campaignsResult.data?.map(c => c.id) || []) as { data: AdRow[] | null }

  const adIdMap = new Map(ads?.map(ad => [ad.meta_ad_id, ad.id]) || [])

  // Upsert metrics for each ad/day
  for (const insight of insights) {
    const adId = adIdMap.get(insight.objectId)
    if (!adId) {
      // Ad not in this scope's campaigns
      continue
    }

    try {
      const { error } = await (supabase.from('ad_daily_metrics') as any).upsert(
        {
          ad_id: adId,
          scope_id: scopeId,
          date: insight.date,
          spend: insight.spend,
          impressions: insight.impressions,
          reach: insight.reach,
          leads: insight.leads,
          frequency: insight.frequency,
        },
        {
          onConflict: 'ad_id,scope_id,date',
        }
      )

      if (error) {
        errors.push(`Ad ${insight.objectId} on ${insight.date}: ${(error as any).message}`)
      } else {
        synced++
      }
    } catch (error) {
      errors.push(`Ad ${insight.objectId} on ${insight.date}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return {
    synced,
    errors,
    dateRange: { start: effectiveStartDate, end: effectiveEndDate },
  }
}

/**
 * Sync ad metrics for all scopes in an ad account.
 */
export async function syncAllScopesAdMetrics(
  adAccountId: string,
  backfillDays: number = DATE_RANGE_LIMITS.DEFAULT_BACKFILL_DAYS
): Promise<Map<string, SyncMetricsResult>> {
  const supabase = createServiceClient()
  const results = new Map<string, SyncMetricsResult>()

  // Get all scopes for this account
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
      const result = await syncAdDailyMetrics(scope.id, undefined, undefined, backfillDays)
      results.set(scope.id, result)
    } catch (error) {
      results.set(scope.id, {
        synced: 0,
        errors: [error instanceof Error ? error.message : String(error)],
        dateRange: { start: '', end: '' },
      })
    }
  }

  return results
}

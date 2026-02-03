import { createServiceClient } from '@/lib/supabase/server'
import { getMetaClient } from '@/lib/meta/client'
import { format, subDays, parseISO } from 'date-fns'
import { DATE_RANGE_LIMITS } from '@/lib/meta/config'

interface SyncScopeMetricsResult {
  synced: number
  errors: string[]
  dateRange: { start: string; end: string }
}

/**
 * Sync scope-level daily metrics.
 * This queries the API with campaign filtering to get properly deduped reach
 * across all campaigns in the scope (reach is non-additive).
 */
export async function syncScopeDailyMetrics(
  scopeId: string,
  dateStart?: string,
  dateEnd?: string,
  backfillDays: number = DATE_RANGE_LIMITS.DEFAULT_BACKFILL_DAYS
): Promise<SyncScopeMetricsResult> {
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

  const adAccount = scope.ad_accounts
  const metaAdAccountId = adAccount.meta_ad_account_id

  // Get campaign IDs
  const campaignIds = scope.scope_campaigns
    .map(sc => sc.campaigns?.meta_campaign_id)
    .filter((id): id is string => Boolean(id))

  if (campaignIds.length === 0) {
    return {
      synced: 0,
      errors: ['No campaigns in scope'],
      dateRange: { start: '', end: '' },
    }
  }

  // Determine date range
  const now = new Date()
  const effectiveEndDate = dateEnd || format(subDays(now, 1), 'yyyy-MM-dd')
  const effectiveStartDate = dateStart || format(subDays(parseISO(effectiveEndDate), backfillDays - 1), 'yyyy-MM-dd')

  // Fetch deduped scope metrics from Meta
  // This uses account-level insights with campaign filtering to get properly deduped reach
  const insights = await metaClient.getScopeDedupedMetrics(
    metaAdAccountId,
    campaignIds,
    effectiveStartDate,
    effectiveEndDate
  )

  // Upsert metrics for each day
  for (const insight of insights) {
    try {
      const { error } = await (supabase.from('scope_daily_metrics') as any).upsert(
        {
          scope_id: scopeId,
          date: insight.date,
          spend: insight.spend,
          impressions: insight.impressions,
          reach: insight.reach,
          leads: insight.leads,
          frequency: insight.frequency,
        },
        {
          onConflict: 'scope_id,date',
        }
      )

      if (error) {
        errors.push(`${insight.date}: ${(error as any).message}`)
      } else {
        synced++
      }
    } catch (error) {
      errors.push(`${insight.date}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return {
    synced,
    errors,
    dateRange: { start: effectiveStartDate, end: effectiveEndDate },
  }
}

/**
 * Sync scope metrics for all scopes in an ad account.
 */
export async function syncAllScopeMetrics(
  adAccountId: string,
  backfillDays: number = DATE_RANGE_LIMITS.DEFAULT_BACKFILL_DAYS
): Promise<Map<string, SyncScopeMetricsResult>> {
  const supabase = createServiceClient()
  const results = new Map<string, SyncScopeMetricsResult>()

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
      const result = await syncScopeDailyMetrics(scope.id, undefined, undefined, backfillDays)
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

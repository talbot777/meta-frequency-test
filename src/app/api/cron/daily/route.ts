import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { syncAccountObjects } from '@/lib/pipeline/sync-objects'
import { syncAdDailyMetrics } from '@/lib/pipeline/sync-ad-metrics'
import { syncScopeDailyMetrics } from '@/lib/pipeline/sync-scope-metrics'
import { computeAllScorecards } from '@/lib/pipeline/compute-scorecard'
import { generateAlerts } from '@/lib/pipeline/generate-alerts'

export const maxDuration = 300 // 5 minutes

/**
 * Daily cron job to run the pipeline for all ad accounts.
 *
 * Configure your cron service (Vercel Cron, GitHub Actions, etc.) to call:
 * POST /api/cron/daily
 *
 * Vercel Cron config (vercel.json):
 * {
 *   "crons": [{
 *     "path": "/api/cron/daily",
 *     "schedule": "0 6 * * *"
 *   }]
 * }
 */
export async function POST(request: NextRequest) {
  try {
    // Verify cron secret (Vercel Cron or custom)
    const authHeader = request.headers.get('authorization')
    const cronSecret = process.env.CRON_SECRET

    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const supabase = createServiceClient()

    // Get all ad accounts
    const { data: accounts, error } = await supabase
      .from('ad_accounts')
      .select('id, meta_ad_account_id, name') as {
        data: Array<{ id: string; meta_ad_account_id: string; name: string }> | null
        error: unknown
      }

    if (error || !accounts) {
      return NextResponse.json({ error: 'Failed to get accounts' }, { status: 500 })
    }

    const results: Record<string, unknown> = {}

    for (const account of accounts) {
      console.log(`[Cron] Processing account: ${account.name}`)
      const accountResults: Record<string, unknown> = {}

      // Sync objects
      try {
        accountResults.objectSync = await syncAccountObjects(account.meta_ad_account_id)
      } catch (error) {
        accountResults.objectSync = { error: error instanceof Error ? error.message : 'Unknown' }
      }

      // Get scopes
      const { data: scopes } = await supabase
        .from('scopes')
        .select('id, name')
        .eq('ad_account_id', account.id) as { data: Array<{ id: string; name: string }> | null }

      if (scopes && scopes.length > 0) {
        accountResults.scopes = {}

        for (const scope of scopes) {
          const scopeResults: Record<string, unknown> = {}

          try {
            // Default backfill of 7 days for daily run
            scopeResults.adMetrics = await syncAdDailyMetrics(scope.id, undefined, undefined, 7)
          } catch (error) {
            scopeResults.adMetrics = { error: error instanceof Error ? error.message : 'Unknown' }
          }

          try {
            scopeResults.scopeMetrics = await syncScopeDailyMetrics(scope.id, undefined, undefined, 7)
          } catch (error) {
            scopeResults.scopeMetrics = { error: error instanceof Error ? error.message : 'Unknown' }
          }

          try {
            scopeResults.scorecards = await computeAllScorecards(scope.id)
          } catch (error) {
            scopeResults.scorecards = { error: error instanceof Error ? error.message : 'Unknown' }
          }

          try {
            scopeResults.alerts = await generateAlerts(scope.id)
          } catch (error) {
            scopeResults.alerts = { error: error instanceof Error ? error.message : 'Unknown' }
          }

          (accountResults.scopes as Record<string, unknown>)[scope.id] = scopeResults
        }
      }

      results[account.id] = accountResults
    }

    console.log('[Cron] Daily pipeline complete')

    return NextResponse.json({
      success: true,
      accountsProcessed: accounts.length,
      results,
    })
  } catch (error) {
    console.error('[Cron] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}

// Allow GET for testing/manual trigger
export async function GET(request: NextRequest) {
  return POST(request)
}

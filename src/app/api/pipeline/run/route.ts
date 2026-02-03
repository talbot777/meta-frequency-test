import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { syncAccountObjects } from '@/lib/pipeline/sync-objects'
import { syncAdDailyMetrics } from '@/lib/pipeline/sync-ad-metrics'
import { syncScopeDailyMetrics } from '@/lib/pipeline/sync-scope-metrics'
import { computeAllScorecards } from '@/lib/pipeline/compute-scorecard'
import { generateAlerts } from '@/lib/pipeline/generate-alerts'

export const maxDuration = 300 // 5 minutes

/**
 * Run the full data pipeline for an ad account.
 * This endpoint should be called by a cron job or manually triggered.
 *
 * POST /api/pipeline/run
 * Body: { adAccountId: string, backfillDays?: number }
 */
export async function POST(request: NextRequest) {
  try {
    // Verify authorization (simple API key check)
    const authHeader = request.headers.get('authorization')
    const expectedKey = process.env.PIPELINE_API_KEY

    if (expectedKey && authHeader !== `Bearer ${expectedKey}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { adAccountId, backfillDays = 7 } = body

    if (!adAccountId) {
      return NextResponse.json({ error: 'adAccountId is required' }, { status: 400 })
    }

    const supabase = createServiceClient()
    const results: Record<string, unknown> = {}

    // Step 1: Sync objects (campaigns, adsets, ads)
    console.log(`[Pipeline] Starting object sync for account ${adAccountId}`)
    try {
      results.objectSync = await syncAccountObjects(adAccountId)
    } catch (error) {
      results.objectSync = { error: error instanceof Error ? error.message : 'Unknown error' }
    }

    // Get all scopes for this account
    const { data: account } = await supabase
      .from('ad_accounts')
      .select('id')
      .eq('meta_ad_account_id', adAccountId)
      .single() as { data: { id: string } | null }

    if (!account) {
      return NextResponse.json({
        error: 'Ad account not found',
        results,
      }, { status: 404 })
    }

    const { data: scopes } = await supabase
      .from('scopes')
      .select('id, name')
      .eq('ad_account_id', account.id) as { data: Array<{ id: string; name: string }> | null }

    if (!scopes || scopes.length === 0) {
      return NextResponse.json({
        message: 'No scopes configured',
        results,
      })
    }

    results.scopes = {}

    for (const scope of scopes) {
      const scopeResults: Record<string, unknown> = {}

      // Step 2: Sync ad-level metrics
      console.log(`[Pipeline] Syncing ad metrics for scope ${scope.name}`)
      try {
        scopeResults.adMetrics = await syncAdDailyMetrics(scope.id, undefined, undefined, backfillDays)
      } catch (error) {
        scopeResults.adMetrics = { error: error instanceof Error ? error.message : 'Unknown error' }
      }

      // Step 3: Sync scope-level metrics
      console.log(`[Pipeline] Syncing scope metrics for scope ${scope.name}`)
      try {
        scopeResults.scopeMetrics = await syncScopeDailyMetrics(scope.id, undefined, undefined, backfillDays)
      } catch (error) {
        scopeResults.scopeMetrics = { error: error instanceof Error ? error.message : 'Unknown error' }
      }

      // Step 4: Compute scorecards
      console.log(`[Pipeline] Computing scorecards for scope ${scope.name}`)
      try {
        scopeResults.scorecards = await computeAllScorecards(scope.id)
      } catch (error) {
        scopeResults.scorecards = { error: error instanceof Error ? error.message : 'Unknown error' }
      }

      // Step 5: Generate alerts
      console.log(`[Pipeline] Generating alerts for scope ${scope.name}`)
      try {
        scopeResults.alerts = await generateAlerts(scope.id)
      } catch (error) {
        scopeResults.alerts = { error: error instanceof Error ? error.message : 'Unknown error' }
      }

      (results.scopes as Record<string, unknown>)[scope.id] = scopeResults
    }

    console.log(`[Pipeline] Complete for account ${adAccountId}`)

    return NextResponse.json({
      success: true,
      results,
    })
  } catch (error) {
    console.error('[Pipeline] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    )
  }
}

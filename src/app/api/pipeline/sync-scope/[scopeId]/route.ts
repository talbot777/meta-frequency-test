import { NextRequest, NextResponse } from 'next/server'
import { syncAdDailyMetrics } from '@/lib/pipeline/sync-ad-metrics'
import { syncScopeDailyMetrics } from '@/lib/pipeline/sync-scope-metrics'
import { computeScorecards } from '@/lib/pipeline/compute-scorecard'
import { generateAlerts } from '@/lib/pipeline/generate-alerts'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ scopeId: string }> }
) {
  try {
    const { scopeId } = await params

    const results = {
      adMetrics: { synced: 0, errors: [] as string[] },
      scopeMetrics: { synced: 0, errors: [] as string[] },
      scorecards: { computed: 0, errors: [] as string[] },
      alerts: { generated: 0, errors: [] as string[] },
    }

    // 1. Sync ad-level metrics from Meta (last 14 days)
    try {
      const adResult = await syncAdDailyMetrics(scopeId, undefined, undefined, 14)
      results.adMetrics = { synced: adResult.synced, errors: adResult.errors }
    } catch (error) {
      results.adMetrics.errors.push(error instanceof Error ? error.message : 'Ad metrics sync failed')
    }

    // 2. Sync scope-level metrics from Meta (last 14 days)
    try {
      const scopeResult = await syncScopeDailyMetrics(scopeId, undefined, undefined, 14)
      results.scopeMetrics = { synced: scopeResult.synced, errors: scopeResult.errors }
    } catch (error) {
      results.scopeMetrics.errors.push(error instanceof Error ? error.message : 'Scope metrics sync failed')
    }

    // 3. Compute scorecards
    try {
      const scorecardResult = await computeScorecards(scopeId)
      results.scorecards = { computed: scorecardResult.computed, errors: scorecardResult.errors }
    } catch (error) {
      results.scorecards.errors.push(error instanceof Error ? error.message : 'Scorecard computation failed')
    }

    // 4. Generate alerts
    try {
      const alertResult = await generateAlerts(scopeId)
      results.alerts = { generated: alertResult.generated, errors: alertResult.errors }
    } catch (error) {
      results.alerts.errors.push(error instanceof Error ? error.message : 'Alert generation failed')
    }

    return NextResponse.json({
      success: true,
      message: 'Sync completed',
      results,
    })
  } catch (error) {
    console.error('Scope sync error:', error)
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Sync failed',
      },
      { status: 500 }
    )
  }
}

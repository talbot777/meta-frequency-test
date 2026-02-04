import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { subDays, format, parseISO } from 'date-fns'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge, SeverityBadge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { MetricCard, formatNumber, formatCurrency, formatPercent } from '@/components/ui/metric-card'
import { ScopeCharts } from './scope-charts'
import { SyncScopeButton } from './sync-scope-button'

interface Props {
  params: Promise<{ scopeId: string }>
}

export default async function ScopeDashboardPage({ params }: Props) {
  const { scopeId } = await params
  const supabase = await createClient()

  // Get scope with account info
  const { data: scope, error: scopeError } = await supabase
    .from('scopes')
    .select(`
      id,
      name,
      scope_type,
      primary_kpi,
      kpi_target,
      ad_account_id,
      ad_accounts!inner (
        id,
        name
      ),
      scope_campaigns (
        campaign_id,
        campaigns (
          id,
          name,
          status
        )
      )
    `)
    .eq('id', scopeId)
    .single() as { data: {
      id: string
      name: string
      scope_type: string
      primary_kpi: string
      kpi_target: number | null
      ad_account_id: string
      ad_accounts: { id: string; name: string }
      scope_campaigns: Array<{ campaign_id: string; campaigns: { id: string; name: string; status: string } | null }>
    } | null; error: unknown }

  if (scopeError || !scope) {
    notFound()
  }

  const account = scope.ad_accounts

  // Get alerts
  type AlertRow = { id: string; alert_type: string; severity: string; message: string; date: string; metadata: unknown }
  const { data: alerts } = await supabase
    .from('alerts')
    .select('id, alert_type, severity, message, date, metadata')
    .eq('scope_id', scopeId)
    .eq('acknowledged', false)
    .order('severity')
    .order('date', { ascending: false })
    .limit(5) as { data: AlertRow[] | null }

  // Get scope metrics for last 14 days
  const today = new Date()
  const startDate = format(subDays(today, 13), 'yyyy-MM-dd')
  const endDate = format(subDays(today, 1), 'yyyy-MM-dd')

  type DailyMetricRow = { date: string; spend: number; impressions: number; reach: number; leads: number; frequency: number | null }
  const { data: dailyMetrics } = await supabase
    .from('scope_daily_metrics')
    .select('date, spend, impressions, reach, leads, frequency')
    .eq('scope_id', scopeId)
    .gte('date', startDate)
    .lte('date', endDate)
    .order('date') as { data: DailyMetricRow[] | null }

  // Calculate summary metrics
  const last7Days = dailyMetrics?.slice(-7) || []
  const previous7Days = dailyMetrics?.slice(0, 7) || []

  const summary = {
    reach7d: last7Days.reduce((sum, m) => sum + (m.reach || 0), 0),
    leads7d: last7Days.reduce((sum, m) => sum + (m.leads || 0), 0),
    spend7d: last7Days.reduce((sum, m) => sum + (m.spend || 0), 0),
    impressions7d: last7Days.reduce((sum, m) => sum + (m.impressions || 0), 0),
    avgFrequency7d: last7Days.filter(m => m.frequency).reduce((sum, m) => sum + m.frequency!, 0) /
      (last7Days.filter(m => m.frequency).length || 1),
  }

  const previousSummary = {
    reach: previous7Days.reduce((sum, m) => sum + (m.reach || 0), 0),
    leads: previous7Days.reduce((sum, m) => sum + (m.leads || 0), 0),
  }

  const cpl7d = summary.leads7d > 0 ? summary.spend7d / summary.leads7d : null

  // Calculate trends
  const reachTrend = previousSummary.reach > 0
    ? (summary.reach7d - previousSummary.reach) / previousSummary.reach
    : 0
  const leadsTrend = previousSummary.leads > 0
    ? (summary.leads7d - previousSummary.leads) / previousSummary.leads
    : 0

  const getTrend = (change: number): 'up' | 'down' | 'flat' => {
    if (change > 0.05) return 'up'
    if (change < -0.05) return 'down'
    return 'flat'
  }

  // Check for saturation
  const avgReachRecent = last7Days.reduce((sum, m) => sum + (m.reach || 0), 0) / (last7Days.length || 1)
  const avgReachPrevious = previous7Days.reduce((sum, m) => sum + (m.reach || 0), 0) / (previous7Days.length || 1)
  const avgFreqRecent = last7Days.filter(m => m.frequency).reduce((sum, m) => sum + m.frequency!, 0) /
    (last7Days.filter(m => m.frequency).length || 1)
  const avgFreqPrevious = previous7Days.filter(m => m.frequency).reduce((sum, m) => sum + m.frequency!, 0) /
    (previous7Days.filter(m => m.frequency).length || 1)

  const isSaturating = avgReachPrevious > 0 && avgFreqPrevious > 0 &&
    (avgReachRecent / avgReachPrevious) < 0.9 &&
    (avgFreqRecent / avgFreqPrevious) > 1.1

  // Get ad role counts
  type ScorecardRow = { ad_id: string; role: string; monopoly_flag: boolean }
  const { data: scorecards } = await supabase
    .from('ad_scorecard')
    .select('ad_id, role, monopoly_flag')
    .eq('scope_id', scopeId)
    .eq('window_days', 7)
    .order('window_end_date', { ascending: false }) as { data: ScorecardRow[] | null }

  // Get unique latest roles per ad
  const latestRoles = new Map<string, { role: string; monopoly: boolean }>()
  scorecards?.forEach(sc => {
    if (!latestRoles.has(sc.ad_id)) {
      latestRoles.set(sc.ad_id, { role: sc.role, monopoly: sc.monopoly_flag })
    }
  })

  const roleCounts = {
    converter: 0,
    explorer: 0,
    hybrid: 0,
    candidate_kill: 0,
  }
  let hasMonopoly = false

  latestRoles.forEach(({ role, monopoly }) => {
    roleCounts[role as keyof typeof roleCounts]++
    if (monopoly) hasMonopoly = true
  })

  // Prepare chart data
  const reachTrendData = {
    daily: dailyMetrics?.map(m => ({ date: m.date, value: m.reach || 0 })) || [],
    sevenDayAvg: calculateMovingAverage(dailyMetrics?.map(m => ({ date: m.date, value: m.reach || 0 })) || [], 7),
  }

  const leadsTrendData = {
    daily: dailyMetrics?.map(m => ({ date: m.date, value: m.leads || 0 })) || [],
    sevenDayAvg: calculateMovingAverage(dailyMetrics?.map(m => ({ date: m.date, value: m.leads || 0 })) || [], 7),
  }

  return (
    <div>
      {/* Breadcrumb */}
      <nav className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        <Link href="/accounts" className="hover:text-gray-900 dark:hover:text-white">
          Accounts
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/accounts/${account.id}/scopes`} className="hover:text-gray-900 dark:hover:text-white">
          {account.name}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-gray-900 dark:text-white">{scope.name}</span>
      </nav>

      {/* Header */}
      <div className="flex justify-between items-start mb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              {scope.name}
            </h1>
            <Badge variant={scope.scope_type === 'leadgen' ? 'info' : 'default'}>
              {scope.scope_type}
            </Badge>
            {isSaturating && (
              <Badge variant="danger">Saturating</Badge>
            )}
          </div>
          {scope.kpi_target && (
            <p className="text-gray-600 dark:text-gray-400 mt-1">
              Target {scope.primary_kpi.toUpperCase()}: {formatCurrency(scope.kpi_target)}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <SyncScopeButton scopeId={scopeId} />
          <Link
            href={`/scopes/${scopeId}/ads`}
            className="px-4 py-2 bg-gray-900 dark:bg-white text-white dark:text-gray-900 rounded-lg font-medium hover:bg-gray-800 dark:hover:bg-gray-100 transition-colors"
          >
            View Ad Scorecard
          </Link>
        </div>
      </div>

      {/* Alerts */}
      {alerts && alerts.length > 0 && (
        <div className="space-y-3 mb-6">
          {alerts.map(alert => (
            <Alert
              key={alert.id}
              variant={alert.severity === 'high' ? 'error' : alert.severity === 'medium' ? 'warning' : 'info'}
              title={alert.alert_type.replace('_', ' ').toUpperCase()}
            >
              {alert.message}
            </Alert>
          ))}
        </div>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <MetricCard
          label="7-Day Reach"
          value={formatNumber(summary.reach7d)}
          trend={getTrend(reachTrend)}
          trendLabel={`${reachTrend >= 0 ? '+' : ''}${formatPercent(reachTrend * 100)} WoW`}
        />
        <MetricCard
          label="7-Day Leads"
          value={summary.leads7d.toString()}
          trend={getTrend(leadsTrend)}
          trendLabel={`${leadsTrend >= 0 ? '+' : ''}${formatPercent(leadsTrend * 100)} WoW`}
        />
        <MetricCard
          label="7-Day CPL"
          value={cpl7d ? formatCurrency(cpl7d) : 'N/A'}
          subValue={scope.kpi_target ? `Target: ${formatCurrency(scope.kpi_target)}` : undefined}
        />
        <MetricCard
          label="Avg Frequency"
          value={summary.avgFrequency7d.toFixed(2)}
          trend={avgFreqRecent > avgFreqPrevious * 1.1 ? 'up' : avgFreqRecent < avgFreqPrevious * 0.9 ? 'down' : 'flat'}
          trendLabel={avgFreqRecent > avgFreqPrevious * 1.1 ? 'Rising' : avgFreqRecent < avgFreqPrevious * 0.9 ? 'Falling' : 'Stable'}
        />
      </div>

      {/* Ad Role Summary */}
      <Card className="mb-6">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Ad Roles</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <Badge variant="success">Converters</Badge>
              <span className="font-semibold">{roleCounts.converter}</span>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="info">Explorers</Badge>
              <span className="font-semibold">{roleCounts.explorer}</span>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="warning">Hybrids</Badge>
              <span className="font-semibold">{roleCounts.hybrid}</span>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="danger">Kill Candidates</Badge>
              <span className="font-semibold">{roleCounts.candidate_kill}</span>
            </div>
            {hasMonopoly && (
              <div className="ml-auto">
                <Badge variant="danger">Monopoly Detected</Badge>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Charts */}
      <ScopeCharts reachData={reachTrendData} leadsData={leadsTrendData} />
    </div>
  )
}

function calculateMovingAverage(
  data: { date: string; value: number }[],
  windowSize: number
): { date: string; value: number }[] {
  return data.map((point, index) => {
    const start = Math.max(0, index - windowSize + 1)
    const window = data.slice(start, index + 1)
    const avg = window.reduce((sum, p) => sum + p.value, 0) / window.length
    return { date: point.date, value: avg }
  })
}

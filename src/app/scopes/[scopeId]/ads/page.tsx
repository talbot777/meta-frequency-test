import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { subDays, format } from 'date-fns'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge, RoleBadge } from '@/components/ui/badge'
import { formatCurrency, formatNumber, formatPercent } from '@/components/ui/metric-card'
import { ScorecardFilters } from './scorecard-filters'

interface Props {
  params: Promise<{ scopeId: string }>
  searchParams: Promise<{ role?: string; campaign?: string; status?: string }>
}

export default async function AdScorecardPage({ params, searchParams }: Props) {
  const { scopeId } = await params
  const filters = await searchParams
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
          name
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
      scope_campaigns: Array<{ campaign_id: string; campaigns: { id: string; name: string } | null }>
    } | null; error: unknown }

  if (scopeError || !scope) {
    notFound()
  }

  const account = scope.ad_accounts
  const campaigns = scope.scope_campaigns
    .map(sc => sc.campaigns)
    .filter((c): c is { id: string; name: string } => c !== null)

  // Get today and date ranges
  const today = new Date()
  const endDate = format(subDays(today, 1), 'yyyy-MM-dd')
  const startDate7d = format(subDays(today, 7), 'yyyy-MM-dd')
  const startDate3d = format(subDays(today, 3), 'yyyy-MM-dd')

  // Get ads in this scope
  const campaignIds = campaigns.map(c => c.id)

  // Build query with conditional filters
  type AdRow = { id: string; name: string; status: string; creative_type: string | null; campaign_id: string }
  let query = supabase
    .from('ads')
    .select('id, name, status, creative_type, campaign_id')
    .in('campaign_id', campaignIds)

  if (filters.status) {
    query = query.eq('status', filters.status)
  }

  if (filters.campaign) {
    query = query.eq('campaign_id', filters.campaign)
  }

  const { data: ads } = await query as { data: AdRow[] | null }

  if (!ads || ads.length === 0) {
    return (
      <div>
        <Breadcrumb account={account} scope={scope} />
        <Header scope={scope} scopeId={scopeId} />
        <Card>
          <CardContent className="text-center py-12">
            <p className="text-gray-600 dark:text-gray-400">
              No ads found in this scope.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const adIds = ads.map(a => a.id)

  // Get scorecards (latest 7d window)
  type ScorecardRow = {
    ad_id: string
    converter_score: number
    explorer_score: number
    role: string
    monopoly_flag: boolean
    saturation_context: boolean
  }
  const { data: scorecards } = await supabase
    .from('ad_scorecard')
    .select('ad_id, converter_score, explorer_score, role, monopoly_flag, saturation_context')
    .eq('scope_id', scopeId)
    .eq('window_days', 7)
    .in('ad_id', adIds)
    .order('window_end_date', { ascending: false }) as { data: ScorecardRow[] | null }

  // Get unique latest scorecard per ad
  const latestScorecard = new Map<string, {
    converterScore: number
    explorerScore: number
    role: string
    monopolyFlag: boolean
    saturationContext: boolean
  }>()

  scorecards?.forEach(sc => {
    if (!latestScorecard.has(sc.ad_id)) {
      latestScorecard.set(sc.ad_id, {
        converterScore: sc.converter_score,
        explorerScore: sc.explorer_score,
        role: sc.role,
        monopolyFlag: sc.monopoly_flag,
        saturationContext: sc.saturation_context,
      })
    }
  })

  // Get metrics for 7d window
  type MetricRow = { ad_id: string; spend: number; impressions: number; reach: number; leads: number }
  const { data: metrics7d } = await supabase
    .from('ad_daily_metrics')
    .select('ad_id, spend, impressions, reach, leads')
    .eq('scope_id', scopeId)
    .in('ad_id', adIds)
    .gte('date', startDate7d)
    .lte('date', endDate) as { data: MetricRow[] | null }

  // Get metrics for 3d window
  const { data: metrics3d } = await supabase
    .from('ad_daily_metrics')
    .select('ad_id, spend, impressions, reach, leads')
    .eq('scope_id', scopeId)
    .in('ad_id', adIds)
    .gte('date', startDate3d)
    .lte('date', endDate) as { data: MetricRow[] | null }

  // Get scope total impressions for share calculation
  const { data: scopeMetrics } = await supabase
    .from('scope_daily_metrics')
    .select('impressions')
    .eq('scope_id', scopeId)
    .gte('date', startDate7d)
    .lte('date', endDate) as { data: Array<{ impressions: number }> | null }

  const totalScopeImpressions = scopeMetrics?.reduce((sum, m) => sum + (m.impressions || 0), 0) || 0

  // Aggregate metrics by ad
  const aggregateMetrics = (data: MetricRow[] | null, adId: string) => {
    const adMetrics = data?.filter(m => m.ad_id === adId) || []
    return {
      spend: adMetrics.reduce((sum, m) => sum + (m.spend || 0), 0),
      impressions: adMetrics.reduce((sum, m) => sum + (m.impressions || 0), 0),
      reach: adMetrics.reduce((sum, m) => sum + (m.reach || 0), 0),
      leads: adMetrics.reduce((sum, m) => sum + (m.leads || 0), 0),
    }
  }

  // Build table data
  type AdTableRow = {
    id: string
    name: string
    status: string
    creativeType: string | null
    campaignId: string
    campaignName: string
    spend3d: number
    leads3d: number
    cpl3d: number | null
    spend7d: number
    leads7d: number
    cpl7d: number | null
    reach7d: number
    impressionShare: number
    converterScore: number
    explorerScore: number
    role: string
    monopolyFlag: boolean
    starvedFlag: boolean
  }

  const tableData: AdTableRow[] = ads.map(ad => {
    const m7d = aggregateMetrics(metrics7d, ad.id)
    const m3d = aggregateMetrics(metrics3d, ad.id)
    const scorecard = latestScorecard.get(ad.id)
    const campaign = campaigns.find(c => c.id === ad.campaign_id)
    const impressionShare = totalScopeImpressions > 0
      ? (m7d.impressions / totalScopeImpressions) * 100
      : 0

    return {
      id: ad.id,
      name: ad.name,
      status: ad.status,
      creativeType: ad.creative_type,
      campaignId: ad.campaign_id,
      campaignName: campaign?.name || 'Unknown',
      spend3d: m3d.spend,
      leads3d: m3d.leads,
      cpl3d: m3d.leads > 0 ? m3d.spend / m3d.leads : null,
      spend7d: m7d.spend,
      leads7d: m7d.leads,
      cpl7d: m7d.leads > 0 ? m7d.spend / m7d.leads : null,
      reach7d: m7d.reach,
      impressionShare,
      converterScore: scorecard?.converterScore || 0,
      explorerScore: scorecard?.explorerScore || 0,
      role: scorecard?.role || 'candidate_kill',
      monopolyFlag: scorecard?.monopolyFlag || false,
      starvedFlag: impressionShare < 5 && scorecard?.role === 'explorer',
    }
  })

  // Apply role filter
  let filteredData = tableData
  if (filters.role) {
    filteredData = filteredData.filter(ad => ad.role === filters.role)
  }

  // Sort by role priority then by spend
  const rolePriority: Record<string, number> = {
    candidate_kill: 0,
    explorer: 1,
    hybrid: 2,
    converter: 3,
  }
  filteredData.sort((a, b) => {
    const roleDiff = rolePriority[a.role] - rolePriority[b.role]
    if (roleDiff !== 0) return roleDiff
    return b.spend7d - a.spend7d
  })

  return (
    <div>
      <Breadcrumb account={account} scope={scope} />
      <Header scope={scope} scopeId={scopeId} />

      {/* Filters */}
      <ScorecardFilters
        campaigns={campaigns}
        currentFilters={filters}
        scopeId={scopeId}
      />

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950">
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Ad
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Role
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    3d Spend
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    3d Leads
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    3d CPL
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    7d Spend
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    7d Leads
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    7d CPL
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    7d Reach
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Impr Share
                  </th>
                  <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                    Flags
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
                {filteredData.map(ad => (
                  <tr key={ad.id} className="hover:bg-gray-50 dark:hover:bg-gray-900">
                    <td className="px-4 py-3">
                      <div>
                        <p className="text-sm font-medium text-gray-900 dark:text-white truncate max-w-xs">
                          {ad.name}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-500 truncate">
                          {ad.campaignName}
                        </p>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <RoleBadge role={ad.role} />
                      <div className="mt-1 text-xs text-gray-500">
                        C:{ad.converterScore} E:{ad.explorerScore}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-gray-900 dark:text-white">
                      {formatCurrency(ad.spend3d)}
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-gray-900 dark:text-white">
                      {ad.leads3d}
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-gray-900 dark:text-white">
                      {ad.cpl3d ? formatCurrency(ad.cpl3d) : '-'}
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-gray-900 dark:text-white">
                      {formatCurrency(ad.spend7d)}
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-gray-900 dark:text-white">
                      {ad.leads7d}
                    </td>
                    <td className="px-4 py-3 text-right text-sm">
                      <span className={getCplColor(ad.cpl7d, scope.kpi_target)}>
                        {ad.cpl7d ? formatCurrency(ad.cpl7d) : '-'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-gray-900 dark:text-white">
                      {formatNumber(ad.reach7d)}
                    </td>
                    <td className="px-4 py-3 text-right text-sm">
                      <span className={getShareColor(ad.impressionShare)}>
                        {formatPercent(ad.impressionShare)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {ad.monopolyFlag && (
                          <Badge variant="danger" className="text-xs">M</Badge>
                        )}
                        {ad.starvedFlag && (
                          <Badge variant="warning" className="text-xs">S</Badge>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Legend */}
      <div className="mt-4 flex items-center gap-6 text-xs text-gray-500 dark:text-gray-500">
        <div className="flex items-center gap-2">
          <Badge variant="danger" className="text-xs">M</Badge>
          <span>Monopoly ({'>'}70% impressions)</span>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="warning" className="text-xs">S</Badge>
          <span>Starved ({'<'}5% impressions)</span>
        </div>
        <div className="flex items-center gap-2">
          <span>C:X E:X = Converter/Explorer scores (0-10)</span>
        </div>
      </div>
    </div>
  )
}

function Breadcrumb({ account, scope }: { account: { id: string; name: string }; scope: { id: string; name: string } }) {
  return (
    <nav className="text-sm text-gray-600 dark:text-gray-400 mb-4">
      <Link href="/accounts" className="hover:text-gray-900 dark:hover:text-white">
        Accounts
      </Link>
      <span className="mx-2">/</span>
      <Link href={`/accounts/${account.id}/scopes`} className="hover:text-gray-900 dark:hover:text-white">
        {account.name}
      </Link>
      <span className="mx-2">/</span>
      <Link href={`/scopes/${scope.id}`} className="hover:text-gray-900 dark:hover:text-white">
        {scope.name}
      </Link>
      <span className="mx-2">/</span>
      <span className="text-gray-900 dark:text-white">Scorecard</span>
    </nav>
  )
}

function Header({ scope, scopeId }: { scope: { name: string; kpi_target: number | null; primary_kpi: string }; scopeId: string }) {
  return (
    <div className="flex justify-between items-start mb-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          Ad Scorecard
        </h1>
        <p className="text-gray-600 dark:text-gray-400 mt-1">
          {scope.name}
          {scope.kpi_target && ` • Target ${scope.primary_kpi.toUpperCase()}: ${formatCurrency(scope.kpi_target)}`}
        </p>
      </div>
      <Link
        href={`/scopes/${scopeId}`}
        className="px-4 py-2 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 rounded-lg font-medium hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
      >
        Back to Dashboard
      </Link>
    </div>
  )
}

function getCplColor(cpl: number | null, target: number | null): string {
  if (!cpl) return 'text-gray-900 dark:text-white'
  if (!target) return 'text-gray-900 dark:text-white'

  if (cpl <= target) return 'text-green-600 dark:text-green-400 font-medium'
  if (cpl <= target * 1.25) return 'text-yellow-600 dark:text-yellow-400'
  return 'text-red-600 dark:text-red-400'
}

function getShareColor(share: number): string {
  if (share > 70) return 'text-red-600 dark:text-red-400 font-medium'
  if (share < 5) return 'text-yellow-600 dark:text-yellow-400'
  return 'text-gray-900 dark:text-white'
}

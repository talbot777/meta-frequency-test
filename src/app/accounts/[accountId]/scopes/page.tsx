import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge, SeverityBadge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'
import { formatNumber, formatCurrency } from '@/components/ui/metric-card'
import { CreateScopeForm } from './create-scope-form'
import { ScopeSuggestions } from './scope-suggestions'
import { SyncButton } from './sync-button'

interface Props {
  params: Promise<{ accountId: string }>
}

export default async function ScopesPage({ params }: Props) {
  const { accountId } = await params
  const supabase = await createClient()

  // Get account info
  const { data: account, error: accountError } = await supabase
    .from('ad_accounts')
    .select('id, name, meta_ad_account_id')
    .eq('id', accountId)
    .single() as { data: { id: string; name: string; meta_ad_account_id: string } | null; error: unknown }

  if (accountError || !account) {
    notFound()
  }

  // Get scopes with health data
  const { data: scopes } = await supabase
    .from('scopes')
    .select(`
      id,
      name,
      scope_type,
      primary_kpi,
      kpi_target,
      created_at,
      scope_campaigns (
        campaign_id,
        campaigns (
          name,
          status
        )
      )
    `)
    .eq('ad_account_id', accountId)
    .order('name') as { data: Array<{
      id: string
      name: string
      scope_type: string
      primary_kpi: string
      kpi_target: number | null
      created_at: string
      scope_campaigns: Array<{
        campaign_id: string
        campaigns: { name: string; status: string } | null
      }>
    }> | null }

  // Get recent alerts for each scope
  const scopeIds = scopes?.map(s => s.id) || []
  const { data: alerts } = scopeIds.length > 0
    ? await supabase
        .from('alerts')
        .select('id, scope_id, alert_type, severity, message')
        .eq('acknowledged', false)
        .in('scope_id', scopeIds) as { data: Array<{
          id: string
          scope_id: string
          alert_type: string
          severity: string
          message: string
        }> | null }
    : { data: null }

  const alertsByScope = new Map<string, typeof alerts>()
  alerts?.forEach(alert => {
    const existing = alertsByScope.get(alert.scope_id) || []
    existing.push(alert)
    alertsByScope.set(alert.scope_id, existing)
  })

  // Get campaigns not in any scope (for suggestions)
  const { data: allCampaigns } = await supabase
    .from('campaigns')
    .select('id, name, objective, destination_type, conversion_event, status')
    .eq('ad_account_id', accountId)
    .in('status', ['ACTIVE', 'PAUSED']) as { data: Array<{
      id: string
      name: string
      objective: string | null
      destination_type: string | null
      conversion_event: string | null
      status: string
    }> | null }

  const scopedCampaignIds = new Set(
    scopes?.flatMap(s =>
      s.scope_campaigns.map(sc => sc.campaign_id)
    ) || []
  )

  const ungroupedCampaigns = allCampaigns?.filter(c => !scopedCampaignIds.has(c.id)) || []

  return (
    <div>
      {/* Breadcrumb */}
      <nav className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        <Link href="/accounts" className="hover:text-gray-900 dark:hover:text-white">
          Accounts
        </Link>
        <span className="mx-2">/</span>
        <span className="text-gray-900 dark:text-white">{account.name}</span>
      </nav>

      <div className="flex justify-between items-start mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Performance Scopes
          </h1>
          <p className="text-gray-600 dark:text-gray-400 mt-1">
            Group campaigns with shared conversion intent for accurate analysis
          </p>
        </div>
        <SyncButton accountId={accountId} />
      </div>

      {/* Scope Suggestions */}
      {ungroupedCampaigns.length > 0 && (
        <ScopeSuggestions
          accountId={accountId}
          campaigns={ungroupedCampaigns}
        />
      )}

      {/* Existing Scopes */}
      {scopes && scopes.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          {scopes.map(scope => {
            const campaigns = scope.scope_campaigns as Array<{
              campaign_id: string
              campaigns: { name: string; status: string } | null
            }>
            const scopeAlerts = alertsByScope.get(scope.id) || []
            const hasHighAlert = scopeAlerts.some(a => a.severity === 'high')

            return (
              <Link key={scope.id} href={`/scopes/${scope.id}`}>
                <Card
                  className={`hover:border-gray-300 dark:hover:border-gray-700 transition-colors cursor-pointer h-full ${
                    hasHighAlert ? 'border-red-300 dark:border-red-800' : ''
                  }`}
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between">
                      <div>
                        <CardTitle className="text-lg">{scope.name}</CardTitle>
                        <CardDescription>
                          {campaigns.length} campaign{campaigns.length !== 1 ? 's' : ''}
                        </CardDescription>
                      </div>
                      <Badge variant={scope.scope_type === 'leadgen' ? 'info' : 'default'}>
                        {scope.scope_type}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {/* KPI Target */}
                      {scope.kpi_target && (
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-gray-600 dark:text-gray-400">
                            Target {scope.primary_kpi.toUpperCase()}
                          </span>
                          <span className="font-medium text-gray-900 dark:text-white">
                            {formatCurrency(scope.kpi_target)}
                          </span>
                        </div>
                      )}

                      {/* Campaigns */}
                      <div className="text-sm">
                        <span className="text-gray-600 dark:text-gray-400">Campaigns:</span>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {campaigns.slice(0, 3).map(sc => (
                            <Badge key={sc.campaign_id} variant="neutral" className="text-xs">
                              {sc.campaigns?.name || 'Unknown'}
                            </Badge>
                          ))}
                          {campaigns.length > 3 && (
                            <Badge variant="neutral" className="text-xs">
                              +{campaigns.length - 3} more
                            </Badge>
                          )}
                        </div>
                      </div>

                      {/* Alerts */}
                      {scopeAlerts.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-2 border-t border-gray-200 dark:border-gray-800">
                          {scopeAlerts.slice(0, 2).map(alert => (
                            <SeverityBadge key={alert.id} severity={alert.severity} />
                          ))}
                          {scopeAlerts.length > 2 && (
                            <Badge variant="neutral">+{scopeAlerts.length - 2}</Badge>
                          )}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </Link>
            )
          })}
        </div>
      ) : (
        <Card className="mb-8">
          <CardContent className="text-center py-8">
            <p className="text-gray-600 dark:text-gray-400">
              No scopes created yet. Create a scope to start tracking performance.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Create New Scope */}
      <Card>
        <CardHeader>
          <CardTitle>Create New Scope</CardTitle>
          <CardDescription>
            Group campaigns with the same conversion intent for accurate reach analysis
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateScopeForm accountId={accountId} />
        </CardContent>
      </Card>
    </div>
  )
}

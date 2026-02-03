import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { formatNumber } from '@/components/ui/metric-card'

export default async function AccountsPage() {
  const supabase = await createClient()

  // Get all ad accounts with their scope health summary
  const { data: accounts, error } = await supabase
    .from('ad_accounts')
    .select(`
      id,
      meta_ad_account_id,
      name,
      timezone,
      created_at,
      scopes (
        id,
        name
      )
    `)
    .order('name') as { data: Array<{
      id: string
      meta_ad_account_id: string
      name: string
      timezone: string
      created_at: string
      scopes: Array<{ id: string; name: string }>
    }> | null; error: { message: string } | null }

  if (error) {
    return (
      <div className="text-center py-12">
        <p className="text-red-500">Error loading accounts: {error.message}</p>
      </div>
    )
  }

  if (!accounts || accounts.length === 0) {
    return (
      <div className="text-center py-12">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
          No Ad Accounts Found
        </h2>
        <p className="text-gray-600 dark:text-gray-400 mb-6">
          Connect your Meta ad accounts to get started.
        </p>
        <Link
          href="/api/meta/connect"
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          Connect Account
        </Link>
      </div>
    )
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Ad Accounts
          </h1>
          <p className="text-gray-600 dark:text-gray-400 mt-1">
            Select an account to view and manage scopes
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {accounts.map(account => {
          const scopeCount = account.scopes?.length || 0

          return (
            <Link key={account.id} href={`/accounts/${account.id}/scopes`}>
              <Card className="hover:border-gray-300 dark:hover:border-gray-700 transition-colors cursor-pointer h-full">
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg">{account.name}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-600 dark:text-gray-400">Account ID</span>
                      <span className="font-mono text-gray-900 dark:text-white">
                        {account.meta_ad_account_id}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-600 dark:text-gray-400">Timezone</span>
                      <span className="text-gray-900 dark:text-white">{account.timezone}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-600 dark:text-gray-400">Scopes</span>
                      <Badge variant={scopeCount > 0 ? 'success' : 'neutral'}>
                        {scopeCount} {scopeCount === 1 ? 'scope' : 'scopes'}
                      </Badge>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

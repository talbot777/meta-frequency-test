'use client'

import { useRouter, useSearchParams } from 'next/navigation'

interface Props {
  campaigns: Array<{ id: string; name: string }>
  currentFilters: { role?: string; campaign?: string; status?: string }
  scopeId: string
}

export function ScorecardFilters({ campaigns, currentFilters, scopeId }: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()

  const updateFilter = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString())
    if (value) {
      params.set(key, value)
    } else {
      params.delete(key)
    }
    router.push(`/scopes/${scopeId}/ads?${params.toString()}`)
  }

  return (
    <div className="flex flex-wrap items-center gap-4 mb-6">
      {/* Role Filter */}
      <div>
        <label className="block text-xs text-gray-500 dark:text-gray-500 mb-1">Role</label>
        <select
          value={currentFilters.role || ''}
          onChange={e => updateFilter('role', e.target.value)}
          className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
        >
          <option value="">All Roles</option>
          <option value="converter">Converter</option>
          <option value="explorer">Explorer</option>
          <option value="hybrid">Hybrid</option>
          <option value="candidate_kill">Kill Candidate</option>
        </select>
      </div>

      {/* Campaign Filter */}
      <div>
        <label className="block text-xs text-gray-500 dark:text-gray-500 mb-1">Campaign</label>
        <select
          value={currentFilters.campaign || ''}
          onChange={e => updateFilter('campaign', e.target.value)}
          className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
        >
          <option value="">All Campaigns</option>
          {campaigns.map(c => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Status Filter */}
      <div>
        <label className="block text-xs text-gray-500 dark:text-gray-500 mb-1">Status</label>
        <select
          value={currentFilters.status || ''}
          onChange={e => updateFilter('status', e.target.value)}
          className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="PAUSED">Paused</option>
        </select>
      </div>

      {/* Quick Filters */}
      <div className="flex items-end gap-2">
        <button
          onClick={() => updateFilter('role', 'candidate_kill')}
          className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
            currentFilters.role === 'candidate_kill'
              ? 'border-red-500 bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300'
              : 'border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          Show Kill Candidates
        </button>
        <button
          onClick={() => {
            const params = new URLSearchParams()
            router.push(`/scopes/${scopeId}/ads?${params.toString()}`)
          }}
          className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
        >
          Clear Filters
        </button>
      </div>
    </div>
  )
}

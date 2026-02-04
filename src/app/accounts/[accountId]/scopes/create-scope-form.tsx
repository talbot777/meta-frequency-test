'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

interface Props {
  accountId: string
}

interface Campaign {
  id: string
  name: string
  objective: string | null
  status: string
}

export function CreateScopeForm({ accountId }: Props) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])

  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Form state
  const [name, setName] = useState('')
  const [scopeType, setScopeType] = useState('leadgen')
  const [primaryKpi, setPrimaryKpi] = useState('cpl')
  const [kpiTarget, setKpiTarget] = useState('')
  const [selectedCampaigns, setSelectedCampaigns] = useState<string[]>([])

  // Filter state
  const [searchQuery, setSearchQuery] = useState('')
  const [objectiveFilter, setObjectiveFilter] = useState<string>('all')

  useEffect(() => {
    async function loadCampaigns() {
      const { data, error } = await supabase
        .from('campaigns')
        .select('id, name, objective, status')
        .eq('ad_account_id', accountId)
        .in('status', ['ACTIVE', 'PAUSED'])
        .order('name')

      if (error) {
        setError('Failed to load campaigns')
      } else {
        setCampaigns((data as Campaign[]) || [])
      }
      setLoading(false)
    }

    loadCampaigns()
  }, [accountId, supabase])

  // Get unique objectives for filter dropdown
  const uniqueObjectives = useMemo(() => {
    const objectives = new Set<string>()
    campaigns.forEach(c => {
      if (c.objective) objectives.add(c.objective)
    })
    return Array.from(objectives).sort()
  }, [campaigns])

  // Filter campaigns based on search and objective
  const filteredCampaigns = useMemo(() => {
    return campaigns.filter(campaign => {
      const matchesSearch = searchQuery === '' ||
        campaign.name.toLowerCase().includes(searchQuery.toLowerCase())
      const matchesObjective = objectiveFilter === 'all' ||
        campaign.objective === objectiveFilter
      return matchesSearch && matchesObjective
    })
  }, [campaigns, searchQuery, objectiveFilter])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!name.trim()) {
      setError('Scope name is required')
      return
    }

    if (selectedCampaigns.length === 0) {
      setError('Select at least one campaign')
      return
    }

    setSubmitting(true)

    try {
      // Create the scope - use any to bypass type issues with browser client
      const scopeData = {
        ad_account_id: accountId,
        name: name.trim(),
        scope_type: scopeType,
        primary_kpi: primaryKpi,
        kpi_target: kpiTarget ? parseFloat(kpiTarget) : null,
      }

      const { data: scope, error: scopeError } = await (supabase
        .from('scopes') as any)
        .insert(scopeData)
        .select('id')
        .single()

      if (scopeError) throw scopeError

      // Add campaigns to the scope
      const scopeCampaigns = selectedCampaigns.map(campaignId => ({
        scope_id: scope.id,
        campaign_id: campaignId,
        weight: 1.0,
      }))

      const { error: joinError } = await (supabase
        .from('scope_campaigns') as any)
        .insert(scopeCampaigns)

      if (joinError) throw joinError

      // Refresh and navigate
      router.refresh()
      router.push(`/scopes/${scope.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create scope')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleCampaign = (campaignId: string) => {
    setSelectedCampaigns(prev =>
      prev.includes(campaignId)
        ? prev.filter(id => id !== campaignId)
        : [...prev, campaignId]
    )
  }

  const selectAllFiltered = () => {
    const filteredIds = filteredCampaigns.map(c => c.id)
    setSelectedCampaigns(prev => {
      const newSet = new Set([...prev, ...filteredIds])
      return Array.from(newSet)
    })
  }

  const deselectAllFiltered = () => {
    const filteredIds = new Set(filteredCampaigns.map(c => c.id))
    setSelectedCampaigns(prev => prev.filter(id => !filteredIds.has(id)))
  }

  if (loading) {
    return <div className="text-gray-600 dark:text-gray-400">Loading campaigns...</div>
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* Scope Name */}
      <div>
        <label htmlFor="name" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          Scope Name
        </label>
        <input
          type="text"
          id="name"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="e.g., Leadgen | Trial Signups | Feb 2026"
          className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
      </div>

      {/* Scope Type and KPI */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="scopeType" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Scope Type
          </label>
          <select
            id="scopeType"
            value={scopeType}
            onChange={e => setScopeType(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
          >
            <option value="leadgen">Lead Generation</option>
            <option value="purchase">Purchase</option>
            <option value="awareness">Awareness</option>
            <option value="custom">Custom</option>
          </select>
        </div>
        <div>
          <label htmlFor="primaryKpi" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Primary KPI
          </label>
          <select
            id="primaryKpi"
            value={primaryKpi}
            onChange={e => setPrimaryKpi(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
          >
            <option value="cpl">CPL (Cost Per Lead)</option>
            <option value="cpa">CPA (Cost Per Action)</option>
            <option value="roas">ROAS</option>
          </select>
        </div>
      </div>

      {/* KPI Target */}
      <div>
        <label htmlFor="kpiTarget" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
          KPI Target (optional)
        </label>
        <div className="relative">
          <span className="absolute left-3 top-2 text-gray-500">$</span>
          <input
            type="number"
            id="kpiTarget"
            value={kpiTarget}
            onChange={e => setKpiTarget(e.target.value)}
            placeholder="e.g., 50"
            step="0.01"
            min="0"
            className="w-full pl-7 pr-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
          />
        </div>
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-500">
          Used to calculate ad efficiency scores
        </p>
      </div>

      {/* Campaign Filters */}
      <div className="space-y-3">
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
          Select Campaigns ({selectedCampaigns.length} selected)
        </label>

        <div className="flex gap-3">
          {/* Search */}
          <div className="flex-1">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by campaign name..."
              className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm"
            />
          </div>

          {/* Objective Filter */}
          <div>
            <select
              value={objectiveFilter}
              onChange={e => setObjectiveFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm"
            >
              <option value="all">All Objectives</option>
              {uniqueObjectives.map(obj => (
                <option key={obj} value={obj}>{obj}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Select All / Deselect All */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={selectAllFiltered}
            className="px-3 py-1 text-xs bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-md text-gray-700 dark:text-gray-300 transition-colors"
          >
            Select All ({filteredCampaigns.length})
          </button>
          <button
            type="button"
            onClick={deselectAllFiltered}
            className="px-3 py-1 text-xs bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-md text-gray-700 dark:text-gray-300 transition-colors"
          >
            Deselect All
          </button>
        </div>

        {/* Campaign List */}
        <div className="border border-gray-300 dark:border-gray-700 rounded-lg max-h-72 overflow-y-auto">
          {filteredCampaigns.length === 0 ? (
            <p className="p-4 text-gray-500 dark:text-gray-500 text-center">
              {campaigns.length === 0
                ? 'No campaigns found for this account'
                : 'No campaigns match your filters'}
            </p>
          ) : (
            filteredCampaigns.map(campaign => (
              <label
                key={campaign.id}
                className={`flex items-center p-3 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer border-b border-gray-200 dark:border-gray-800 last:border-0 ${
                  selectedCampaigns.includes(campaign.id) ? 'bg-blue-50 dark:bg-blue-950' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={selectedCampaigns.includes(campaign.id)}
                  onChange={() => toggleCampaign(campaign.id)}
                  className="rounded border-gray-300 dark:border-gray-700 text-blue-600 focus:ring-blue-500"
                />
                <div className="ml-3 flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                    {campaign.name}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-500">
                    {campaign.objective || 'No objective'} • {campaign.status}
                  </p>
                </div>
              </label>
            ))
          )}
        </div>
      </div>

      {/* Submit */}
      <button
        type="submit"
        disabled={submitting}
        className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-medium rounded-lg transition-colors"
      >
        {submitting ? 'Creating...' : 'Create Scope'}
      </button>
    </form>
  )
}

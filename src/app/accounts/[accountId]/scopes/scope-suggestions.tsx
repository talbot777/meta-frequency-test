'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert } from '@/components/ui/alert'

interface Campaign {
  id: string
  name: string
  objective: string | null
  destination_type: string | null
  conversion_event: string | null
  status: string
}

interface Props {
  accountId: string
  campaigns: Campaign[]
}

interface Suggestion {
  campaignIds: string[]
  campaignNames: string[]
  suggestedName: string
  scopeType: string
  confidence: number
  reasons: string[]
}

export function ScopeSuggestions({ accountId, campaigns }: Props) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [creating, setCreating] = useState<string | null>(null)

  // Generate suggestions client-side
  const suggestions = useMemo(() => generateSuggestions(campaigns), [campaigns])

  const handleAcceptSuggestion = async (suggestion: Suggestion) => {
    setCreating(suggestion.suggestedName)

    try {
      // Create the scope - use any to bypass type issues with browser client
      const scopeData = {
        ad_account_id: accountId,
        name: suggestion.suggestedName,
        scope_type: suggestion.scopeType,
        primary_kpi: suggestion.scopeType === 'purchase' ? 'cpa' : 'cpl',
      }

      const { data: scope, error: scopeError } = await (supabase
        .from('scopes') as any)
        .insert(scopeData)
        .select('id')
        .single()

      if (scopeError) throw scopeError

      // Add campaigns
      const scopeCampaigns = suggestion.campaignIds.map(campaignId => ({
        scope_id: scope.id,
        campaign_id: campaignId,
        weight: 1.0,
      }))

      const { error: joinError } = await (supabase
        .from('scope_campaigns') as any)
        .insert(scopeCampaigns)

      if (joinError) throw joinError

      router.refresh()
    } catch (err) {
      console.error('Failed to create scope:', err)
    } finally {
      setCreating(null)
    }
  }

  if (suggestions.length === 0) {
    return null
  }

  return (
    <div className="mb-8">
      <Alert variant="info" title="Grouping Suggestions">
        We detected campaigns that might belong together. Review and accept to create scopes automatically.
      </Alert>

      <div className="mt-4 space-y-4">
        {suggestions.map((suggestion, index) => (
          <Card key={index} className="border-blue-200 dark:border-blue-800">
            <CardContent className="py-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2">
                    <h4 className="font-medium text-gray-900 dark:text-white">
                      {suggestion.suggestedName}
                    </h4>
                    <Badge variant="info">{Math.round(suggestion.confidence * 100)}% match</Badge>
                  </div>
                  <div className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                    {suggestion.reasons.join(' • ')}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {suggestion.campaignNames.map((name, i) => (
                      <Badge key={i} variant="neutral" className="text-xs">
                        {name}
                      </Badge>
                    ))}
                  </div>
                </div>
                <button
                  onClick={() => handleAcceptSuggestion(suggestion)}
                  disabled={creating !== null}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  {creating === suggestion.suggestedName ? 'Creating...' : 'Accept'}
                </button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

function generateSuggestions(campaigns: Campaign[]): Suggestion[] {
  const groups = new Map<string, Campaign[]>()

  // Group by objective + destination type
  for (const campaign of campaigns) {
    const key = `${campaign.objective || 'unknown'}|${campaign.destination_type || 'unknown'}`
    const existing = groups.get(key) || []
    existing.push(campaign)
    groups.set(key, existing)
  }

  const suggestions: Suggestion[] = []

  for (const [key, groupCampaigns] of groups) {
    if (groupCampaigns.length < 2) continue

    const [objective, destType] = key.split('|')
    const reasons: string[] = []
    let confidence = 0

    // Check objective match
    if (objective !== 'unknown') {
      confidence += 0.4
      reasons.push(`Same objective: ${objective}`)
    }

    // Check destination type
    if (destType !== 'unknown') {
      confidence += 0.2
      reasons.push(`Same destination: ${destType === 'instant_form' ? 'Instant Forms' : destType}`)
    }

    // Check conversion event
    const events = new Set(groupCampaigns.map(c => c.conversion_event).filter(Boolean))
    if (events.size === 1) {
      confidence += 0.4
      reasons.push(`Same conversion event`)
    }

    if (confidence >= 0.6) {
      // Determine scope type
      const scopeType = objective?.toLowerCase().includes('lead')
        ? 'leadgen'
        : objective?.toLowerCase().includes('purchase') || objective?.toLowerCase().includes('conversion')
        ? 'purchase'
        : 'custom'

      // Generate name
      const now = new Date()
      const monthYear = now.toLocaleString('en-US', { month: 'short', year: 'numeric' })
      const baseName = scopeType === 'leadgen'
        ? destType === 'instant_form' ? 'Lead Forms' : 'Leadgen'
        : scopeType === 'purchase'
        ? 'Purchase'
        : 'Custom'

      suggestions.push({
        campaignIds: groupCampaigns.map(c => c.id),
        campaignNames: groupCampaigns.map(c => c.name),
        suggestedName: `${baseName} | ${monthYear}`,
        scopeType,
        confidence,
        reasons,
      })
    }
  }

  return suggestions.sort((a, b) => b.confidence - a.confidence)
}

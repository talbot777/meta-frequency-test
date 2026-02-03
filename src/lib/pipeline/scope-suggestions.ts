import { createServiceClient } from '@/lib/supabase/server'
import { LEADGEN_OBJECTIVES, PURCHASE_OBJECTIVES } from '@/lib/meta/config'
import type { ScopeSuggestion, ScopeType } from '@/types'

interface CampaignData {
  id: string
  name: string
  objective: string | null
  optimizationGoal: string | null
  destinationType: string | null
  conversionEvent: string | null
  status: string
}

interface GroupKey {
  objective: string | null
  destinationType: string | null
  conversionEvent: string | null
}

/**
 * Generate scope suggestions for ungrouped campaigns in an ad account.
 * Groups campaigns by objective, destination type, and conversion event.
 */
export async function generateScopeSuggestions(
  adAccountId: string
): Promise<ScopeSuggestion[]> {
  const supabase = createServiceClient()

  // Get all campaigns for this account
  type CampaignRow = {
    id: string
    name: string
    objective: string | null
    optimization_goal: string | null
    destination_type: string | null
    conversion_event: string | null
    status: string
  }
  const { data: campaigns, error } = await supabase
    .from('campaigns')
    .select('id, name, objective, optimization_goal, destination_type, conversion_event, status')
    .eq('ad_account_id', adAccountId)
    .in('status', ['ACTIVE', 'PAUSED']) as { data: CampaignRow[] | null; error: { message: string } | null }

  if (error || !campaigns) {
    throw new Error(`Failed to get campaigns: ${error?.message}`)
  }

  // Get campaigns that are already in a scope
  type ScopeCampaignRow = { campaign_id: string }
  const { data: scopedCampaigns } = await supabase
    .from('scope_campaigns')
    .select('campaign_id') as { data: ScopeCampaignRow[] | null }

  const scopedIds = new Set(scopedCampaigns?.map(sc => sc.campaign_id) || [])

  // Filter to ungrouped campaigns
  const ungroupedCampaigns: CampaignData[] = campaigns
    .filter(c => !scopedIds.has(c.id))
    .map(c => ({
      id: c.id,
      name: c.name,
      objective: c.objective,
      optimizationGoal: c.optimization_goal,
      destinationType: c.destination_type,
      conversionEvent: c.conversion_event,
      status: c.status,
    }))

  if (ungroupedCampaigns.length === 0) {
    return []
  }

  // Group campaigns by matching criteria
  const groups = groupCampaigns(ungroupedCampaigns)

  // Generate suggestions for groups with 2+ campaigns
  const suggestions: ScopeSuggestion[] = []

  for (const [, campaigns] of groups) {
    if (campaigns.length >= 2) {
      const suggestion = createSuggestion(campaigns)
      if (suggestion.confidence >= 0.7) {
        suggestions.push(suggestion)
      }
    }
  }

  // Sort by confidence descending
  suggestions.sort((a, b) => b.confidence - a.confidence)

  return suggestions
}

function groupCampaigns(campaigns: CampaignData[]): Map<string, CampaignData[]> {
  const groups = new Map<string, CampaignData[]>()

  for (const campaign of campaigns) {
    // Skip campaigns with no grouping signals
    if (!campaign.objective && !campaign.destinationType && !campaign.conversionEvent) {
      continue
    }

    // Create group key based on matching criteria
    const key = createGroupKey(campaign)

    const existing = groups.get(key) || []
    existing.push(campaign)
    groups.set(key, existing)
  }

  return groups
}

function createGroupKey(campaign: CampaignData): string {
  // Normalize objective to type
  const scopeType = getScopeType(campaign.objective)

  return JSON.stringify({
    scopeType,
    destinationType: campaign.destinationType || 'unknown',
    conversionEvent: campaign.conversionEvent || 'unknown',
  })
}

function getScopeType(objective: string | null): ScopeType {
  if (!objective) return 'custom'

  const normalizedObjective = objective.toUpperCase()

  if (LEADGEN_OBJECTIVES.some(o => normalizedObjective.includes(o))) {
    return 'leadgen'
  }

  if (PURCHASE_OBJECTIVES.some(o => normalizedObjective.includes(o))) {
    return 'purchase'
  }

  if (normalizedObjective.includes('AWARENESS') || normalizedObjective.includes('REACH')) {
    return 'awareness'
  }

  return 'custom'
}

function createSuggestion(campaigns: CampaignData[]): ScopeSuggestion {
  const reasons: string[] = []
  let confidence = 0

  // Get the common attributes
  const objectives = new Set(campaigns.map(c => c.objective).filter(Boolean))
  const destinations = new Set(campaigns.map(c => c.destinationType).filter(Boolean))
  const events = new Set(campaigns.map(c => c.conversionEvent).filter(Boolean))

  // Check objective match
  if (objectives.size === 1) {
    confidence += 0.4
    reasons.push(`Same objective: ${Array.from(objectives)[0]}`)
  }

  // Check destination type match
  if (destinations.size === 1) {
    confidence += 0.2
    const dest = Array.from(destinations)[0]
    reasons.push(`Same destination: ${dest === 'instant_form' ? 'Instant Forms' : dest}`)
  }

  // Check conversion event match
  if (events.size === 1) {
    confidence += 0.4
    reasons.push(`Same conversion event: ${Array.from(events)[0]}`)
  }

  // Determine scope type
  const scopeType = getScopeType(Array.from(objectives)[0] || null)

  // Generate suggested name
  const suggestedName = generateScopeName(scopeType, campaigns, Array.from(destinations)[0] ?? undefined)

  return {
    campaignIds: campaigns.map(c => c.id),
    campaignNames: campaigns.map(c => c.name),
    suggestedName,
    scopeType,
    confidence,
    reasons,
  }
}

function generateScopeName(
  scopeType: ScopeType,
  campaigns: CampaignData[],
  destination?: string
): string {
  const now = new Date()
  const monthYear = now.toLocaleString('en-US', { month: 'short', year: 'numeric' })

  // Try to extract common naming patterns from campaign names
  const commonPrefix = findCommonPrefix(campaigns.map(c => c.name))

  let baseName: string
  if (commonPrefix && commonPrefix.length > 3) {
    baseName = commonPrefix.trim()
  } else {
    switch (scopeType) {
      case 'leadgen':
        baseName = destination === 'instant_form' ? 'Lead Forms' : 'Leadgen'
        break
      case 'purchase':
        baseName = 'Purchase'
        break
      case 'awareness':
        baseName = 'Awareness'
        break
      default:
        baseName = 'Custom'
    }
  }

  return `${baseName} | ${monthYear}`
}

function findCommonPrefix(names: string[]): string {
  if (names.length === 0) return ''
  if (names.length === 1) return names[0]

  let prefix = ''
  const firstName = names[0]

  for (let i = 0; i < firstName.length; i++) {
    const char = firstName[i]
    if (names.every(name => name[i] === char)) {
      prefix += char
    } else {
      break
    }
  }

  // Clean up trailing separators
  return prefix.replace(/[\s\-_|]+$/, '')
}

/**
 * Check if two campaigns should NOT be grouped together.
 * Returns true if they should be kept separate.
 */
export function shouldSeparateCampaigns(
  campaign1: CampaignData,
  campaign2: CampaignData
): { separate: boolean; reason?: string } {
  // Never group purchase with leadgen
  const type1 = getScopeType(campaign1.objective)
  const type2 = getScopeType(campaign2.objective)

  if (
    (type1 === 'leadgen' && type2 === 'purchase') ||
    (type1 === 'purchase' && type2 === 'leadgen')
  ) {
    return { separate: true, reason: 'Different conversion types (leadgen vs purchase)' }
  }

  // Never group different destination types
  if (
    campaign1.destinationType &&
    campaign2.destinationType &&
    campaign1.destinationType !== campaign2.destinationType
  ) {
    return { separate: true, reason: 'Different destination types' }
  }

  return { separate: false }
}

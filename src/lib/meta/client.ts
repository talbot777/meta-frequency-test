import {
  META_API_BASE_URL,
  RETRY_CONFIG,
  AD_INSIGHT_FIELDS,
  CAMPAIGN_INSIGHT_FIELDS,
  LEAD_ACTION_TYPES,
} from './config'
import type {
  MetaApiResponse,
  MetaAdAccount,
  MetaCampaign,
  MetaAdSet,
  MetaAd,
  MetaInsight,
  MetaInsightsResponse,
  ParsedDailyMetrics,
} from './types'

export class MetaApiClient {
  private accessToken: string

  constructor(accessToken?: string) {
    this.accessToken = accessToken || process.env.META_ACCESS_TOKEN || ''
    if (!this.accessToken) {
      throw new Error('Meta access token is required')
    }
  }

  private async fetch<T>(url: string, options?: RequestInit): Promise<T> {
    const urlWithToken = new URL(url)
    urlWithToken.searchParams.set('access_token', this.accessToken)

    let lastError: Error | null = null
    let delay = RETRY_CONFIG.INITIAL_DELAY_MS

    for (let attempt = 0; attempt <= RETRY_CONFIG.MAX_RETRIES; attempt++) {
      try {
        const response = await fetch(urlWithToken.toString(), {
          ...options,
          headers: {
            'Content-Type': 'application/json',
            ...options?.headers,
          },
        })

        if (!response.ok) {
          const errorData = await response.json()

          // Check for rate limiting
          if (response.status === 429 || errorData.error?.code === 17) {
            throw new Error(`Rate limited: ${errorData.error?.message || 'Unknown'}`)
          }

          // Check for transient errors
          if (response.status >= 500) {
            throw new Error(`Server error: ${response.status}`)
          }

          throw new Error(errorData.error?.message || `HTTP ${response.status}`)
        }

        return response.json()
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))

        // Only retry on transient errors
        const isRetryable =
          lastError.message.includes('Rate limited') ||
          lastError.message.includes('Server error') ||
          lastError.message.includes('fetch failed')

        if (!isRetryable || attempt === RETRY_CONFIG.MAX_RETRIES) {
          break
        }

        // Wait before retry
        await new Promise(resolve => setTimeout(resolve, delay))
        delay = Math.min(delay * RETRY_CONFIG.BACKOFF_MULTIPLIER, RETRY_CONFIG.MAX_DELAY_MS)
      }
    }

    throw lastError || new Error('Unknown error')
  }

  // ============================================
  // Ad Account Methods
  // ============================================

  async getAdAccount(accountId: string): Promise<MetaAdAccount> {
    const fields = 'id,account_id,name,timezone_name,currency,account_status'
    const url = `${META_API_BASE_URL}/act_${accountId}?fields=${fields}`
    return this.fetch<MetaAdAccount>(url)
  }

  async listAdAccounts(userId: string = 'me'): Promise<MetaAdAccount[]> {
    const fields = 'id,account_id,name,timezone_name,currency,account_status'
    const url = `${META_API_BASE_URL}/${userId}/adaccounts?fields=${fields}&limit=100`
    const response = await this.fetch<MetaApiResponse<MetaAdAccount>>(url)
    return response.data
  }

  // ============================================
  // Campaign Methods
  // ============================================

  async listCampaigns(accountId: string): Promise<MetaCampaign[]> {
    const fields = 'id,name,status,objective,special_ad_categories,created_time,updated_time'
    const url = `${META_API_BASE_URL}/act_${accountId}/campaigns?fields=${fields}&limit=500`

    const allCampaigns: MetaCampaign[] = []
    let currentUrl: string | null = url

    while (currentUrl) {
      const response: MetaApiResponse<MetaCampaign> = await this.fetch<MetaApiResponse<MetaCampaign>>(currentUrl)
      allCampaigns.push(...response.data)
      currentUrl = response.paging?.next || null
    }

    return allCampaigns
  }

  // ============================================
  // Ad Set Methods
  // ============================================

  async listAdSets(accountId: string): Promise<MetaAdSet[]> {
    const fields = 'id,name,status,campaign_id,optimization_goal,destination_type,promoted_object,created_time,updated_time'
    const url = `${META_API_BASE_URL}/act_${accountId}/adsets?fields=${fields}&limit=500`

    const allAdSets: MetaAdSet[] = []
    let currentUrl: string | null = url

    while (currentUrl) {
      const response: MetaApiResponse<MetaAdSet> = await this.fetch<MetaApiResponse<MetaAdSet>>(currentUrl)
      allAdSets.push(...response.data)
      currentUrl = response.paging?.next || null
    }

    return allAdSets
  }

  // ============================================
  // Ad Methods
  // ============================================

  async listAds(accountId: string): Promise<MetaAd[]> {
    const fields = 'id,name,status,campaign_id,adset_id,creative{id,object_type},created_time,updated_time'
    const url = `${META_API_BASE_URL}/act_${accountId}/ads?fields=${fields}&limit=500`

    const allAds: MetaAd[] = []
    let currentUrl: string | null = url

    while (currentUrl) {
      const response: MetaApiResponse<MetaAd> = await this.fetch<MetaApiResponse<MetaAd>>(currentUrl)
      allAds.push(...response.data)
      currentUrl = response.paging?.next || null
    }

    return allAds
  }

  // ============================================
  // Insights Methods
  // ============================================

  async getAdInsights(
    accountId: string,
    dateStart: string,
    dateEnd: string
  ): Promise<ParsedDailyMetrics[]> {
    const fields = AD_INSIGHT_FIELDS.join(',')
    const url = `${META_API_BASE_URL}/act_${accountId}/insights`
    const params = new URLSearchParams({
      fields,
      level: 'ad',
      time_increment: '1',
      time_range: JSON.stringify({ since: dateStart, until: dateEnd }),
      limit: '500',
    })

    const allInsights: MetaInsight[] = []
    let currentUrl: string | null = `${url}?${params.toString()}`

    while (currentUrl) {
      const response: MetaInsightsResponse = await this.fetch<MetaInsightsResponse>(currentUrl)
      allInsights.push(...response.data)
      currentUrl = response.paging?.next || null
    }

    return this.parseInsights(allInsights, 'ad')
  }

  async getCampaignInsights(
    accountId: string,
    campaignIds: string[],
    dateStart: string,
    dateEnd: string
  ): Promise<ParsedDailyMetrics[]> {
    const fields = CAMPAIGN_INSIGHT_FIELDS.join(',')
    const url = `${META_API_BASE_URL}/act_${accountId}/insights`

    // Filter by specific campaigns for scope-level metrics
    const filtering = JSON.stringify([
      { field: 'campaign.id', operator: 'IN', value: campaignIds }
    ])

    const params = new URLSearchParams({
      fields,
      level: 'campaign',
      time_increment: '1',
      time_range: JSON.stringify({ since: dateStart, until: dateEnd }),
      filtering,
      limit: '500',
    })

    const allInsights: MetaInsight[] = []
    let currentUrl: string | null = `${url}?${params.toString()}`

    while (currentUrl) {
      const response: MetaInsightsResponse = await this.fetch<MetaInsightsResponse>(currentUrl)
      allInsights.push(...response.data)
      currentUrl = response.paging?.next || null
    }

    return this.parseInsights(allInsights, 'campaign')
  }

  /**
   * Get scope-level deduped reach by querying at account level with campaign filtering.
   * This returns a single reach value that is properly deduped across all campaigns in the scope.
   */
  async getScopeDedupedMetrics(
    accountId: string,
    campaignIds: string[],
    dateStart: string,
    dateEnd: string
  ): Promise<ParsedDailyMetrics[]> {
    const fields = 'spend,impressions,reach,frequency,actions'
    const url = `${META_API_BASE_URL}/act_${accountId}/insights`

    // Filter by specific campaigns
    const filtering = JSON.stringify([
      { field: 'campaign.id', operator: 'IN', value: campaignIds }
    ])

    const params = new URLSearchParams({
      fields,
      level: 'account',
      time_increment: '1',
      time_range: JSON.stringify({ since: dateStart, until: dateEnd }),
      filtering,
      limit: '500',
    })

    const allInsights: MetaInsight[] = []
    let currentUrl: string | null = `${url}?${params.toString()}`

    while (currentUrl) {
      const response: MetaInsightsResponse = await this.fetch<MetaInsightsResponse>(currentUrl)
      allInsights.push(...response.data)
      currentUrl = response.paging?.next || null
    }

    // Parse as scope-level metrics
    return allInsights.map(insight => ({
      objectId: 'scope', // Will be replaced with actual scope ID by caller
      objectName: 'scope',
      date: insight.date_start,
      spend: parseFloat(insight.spend) || 0,
      impressions: parseInt(insight.impressions) || 0,
      reach: parseInt(insight.reach) || 0,
      leads: this.extractLeads(insight.actions),
      frequency: insight.frequency ? parseFloat(insight.frequency) : null,
    }))
  }

  private parseInsights(
    insights: MetaInsight[],
    level: 'ad' | 'campaign'
  ): ParsedDailyMetrics[] {
    return insights.map(insight => ({
      objectId: level === 'ad' ? insight.ad_id! : insight.campaign_id!,
      objectName: level === 'ad' ? insight.ad_name! : insight.campaign_name!,
      date: insight.date_start,
      spend: parseFloat(insight.spend) || 0,
      impressions: parseInt(insight.impressions) || 0,
      reach: parseInt(insight.reach) || 0,
      leads: this.extractLeads(insight.actions),
      frequency: insight.frequency ? parseFloat(insight.frequency) : null,
    }))
  }

  private extractLeads(actions?: { action_type: string; value: string }[]): number {
    if (!actions) return 0

    for (const action of actions) {
      if (LEAD_ACTION_TYPES.includes(action.action_type as typeof LEAD_ACTION_TYPES[number])) {
        return parseInt(action.value) || 0
      }
    }

    return 0
  }
}

// Singleton instance for server-side use
let clientInstance: MetaApiClient | null = null

export function getMetaClient(): MetaApiClient {
  if (!clientInstance) {
    clientInstance = new MetaApiClient()
  }
  return clientInstance
}

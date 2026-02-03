import { createServiceClient } from '@/lib/supabase/server'
import { getMetaClient } from '@/lib/meta/client'
import {
  LEADGEN_OBJECTIVES,
  PURCHASE_OBJECTIVES,
  INSTANT_FORM_DESTINATIONS,
  WEBSITE_DESTINATIONS,
} from '@/lib/meta/config'
import type { MetaCampaign, MetaAdSet, MetaAd } from '@/lib/meta/types'

interface SyncResult {
  campaigns: { synced: number; errors: string[] }
  adsets: { synced: number; errors: string[] }
  ads: { synced: number; errors: string[] }
}

/**
 * Sync all objects (campaigns, adsets, ads) for an ad account from Meta API to Supabase.
 * This should be run daily or weekly to keep metadata fresh.
 */
export async function syncAccountObjects(
  metaAdAccountId: string
): Promise<SyncResult> {
  const supabase = createServiceClient()
  const metaClient = getMetaClient()

  const result: SyncResult = {
    campaigns: { synced: 0, errors: [] },
    adsets: { synced: 0, errors: [] },
    ads: { synced: 0, errors: [] },
  }

  // Get or create the ad account in our database
  type AccountIdRow = { id: string }
  const { data: adAccount, error: accountError } = await supabase
    .from('ad_accounts')
    .select('id')
    .eq('meta_ad_account_id', metaAdAccountId)
    .single() as { data: AccountIdRow | null; error: unknown }

  if (accountError || !adAccount) {
    // Account doesn't exist, create it
    const metaAccount = await metaClient.getAdAccount(metaAdAccountId)
    const { data: newAccount, error: createError } = await (supabase
      .from('ad_accounts') as any)
      .insert({
        meta_ad_account_id: metaAdAccountId,
        name: metaAccount.name,
        timezone: metaAccount.timezone_name,
      })
      .select('id')
      .single() as { data: AccountIdRow | null; error: { message: string } | null }

    if (createError || !newAccount) {
      throw new Error(`Failed to create ad account: ${createError?.message}`)
    }
  }

  const { data: account } = await supabase
    .from('ad_accounts')
    .select('id')
    .eq('meta_ad_account_id', metaAdAccountId)
    .single() as { data: AccountIdRow | null }

  if (!account) {
    throw new Error('Ad account not found after creation')
  }

  const adAccountId = account.id

  // Sync campaigns
  try {
    const metaCampaigns = await metaClient.listCampaigns(metaAdAccountId)
    const campaignResults = await syncCampaigns(supabase, adAccountId, metaCampaigns)
    result.campaigns = campaignResults
  } catch (error) {
    result.campaigns.errors.push(error instanceof Error ? error.message : String(error))
  }

  // Sync adsets
  try {
    const metaAdSets = await metaClient.listAdSets(metaAdAccountId)
    const adsetResults = await syncAdSets(supabase, metaAdSets)
    result.adsets = adsetResults
  } catch (error) {
    result.adsets.errors.push(error instanceof Error ? error.message : String(error))
  }

  // Sync ads
  try {
    const metaAds = await metaClient.listAds(metaAdAccountId)
    const adResults = await syncAds(supabase, metaAds)
    result.ads = adResults
  } catch (error) {
    result.ads.errors.push(error instanceof Error ? error.message : String(error))
  }

  return result
}

async function syncCampaigns(
  supabase: ReturnType<typeof createServiceClient>,
  adAccountId: string,
  metaCampaigns: MetaCampaign[]
): Promise<{ synced: number; errors: string[] }> {
  const errors: string[] = []
  let synced = 0

  for (const campaign of metaCampaigns) {
    try {
      const { error } = await (supabase.from('campaigns') as any).upsert(
        {
          ad_account_id: adAccountId,
          meta_campaign_id: campaign.id,
          name: campaign.name,
          objective: campaign.objective,
          status: campaign.status,
        },
        {
          onConflict: 'meta_campaign_id',
        }
      )

      if (error) {
        errors.push(`Campaign ${campaign.id}: ${(error as any).message}`)
      } else {
        synced++
      }
    } catch (error) {
      errors.push(`Campaign ${campaign.id}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return { synced, errors }
}

async function syncAdSets(
  supabase: ReturnType<typeof createServiceClient>,
  metaAdSets: MetaAdSet[]
): Promise<{ synced: number; errors: string[] }> {
  const errors: string[] = []
  let synced = 0

  type CampaignIdRow = { id: string }
  for (const adset of metaAdSets) {
    try {
      // First, get the campaign's internal ID
      const { data: campaign } = await supabase
        .from('campaigns')
        .select('id')
        .eq('meta_campaign_id', adset.campaign_id)
        .single() as { data: CampaignIdRow | null }

      if (!campaign) {
        errors.push(`AdSet ${adset.id}: Campaign ${adset.campaign_id} not found`)
        continue
      }

      // Determine destination type
      const destinationType = mapDestinationType(adset.destination_type)

      // Get conversion event from promoted object
      const conversionEvent = adset.promoted_object?.custom_event_type || null

      // Update campaign metadata
      await (supabase.from('campaigns') as any)
        .update({
          optimization_goal: adset.optimization_goal,
          destination_type: destinationType,
          conversion_event: conversionEvent,
        })
        .eq('id', campaign.id)

      // Upsert the adset
      const { error } = await (supabase.from('adsets') as any).upsert(
        {
          campaign_id: campaign.id,
          meta_adset_id: adset.id,
          name: adset.name,
          status: adset.status,
        },
        {
          onConflict: 'meta_adset_id',
        }
      )

      if (error) {
        errors.push(`AdSet ${adset.id}: ${(error as any).message}`)
      } else {
        synced++
      }
    } catch (error) {
      errors.push(`AdSet ${adset.id}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return { synced, errors }
}

async function syncAds(
  supabase: ReturnType<typeof createServiceClient>,
  metaAds: MetaAd[]
): Promise<{ synced: number; errors: string[] }> {
  const errors: string[] = []
  let synced = 0

  type IdRow = { id: string }
  for (const ad of metaAds) {
    try {
      // Get the campaign's internal ID
      const { data: campaign } = await supabase
        .from('campaigns')
        .select('id')
        .eq('meta_campaign_id', ad.campaign_id)
        .single() as { data: IdRow | null }

      if (!campaign) {
        errors.push(`Ad ${ad.id}: Campaign ${ad.campaign_id} not found`)
        continue
      }

      // Get the adset's internal ID (if available)
      let adsetId: string | null = null
      if (ad.adset_id) {
        const { data: adset } = await supabase
          .from('adsets')
          .select('id')
          .eq('meta_adset_id', ad.adset_id)
          .single() as { data: IdRow | null }
        adsetId = adset?.id || null
      }

      // Determine creative type
      const creativeType = mapCreativeType(ad.creative?.object_type)

      const { error } = await (supabase.from('ads') as any).upsert(
        {
          campaign_id: campaign.id,
          adset_id: adsetId,
          meta_ad_id: ad.id,
          name: ad.name,
          status: ad.status,
          creative_type: creativeType,
          creative_hash: ad.creative?.id || null,
        },
        {
          onConflict: 'meta_ad_id',
        }
      )

      if (error) {
        errors.push(`Ad ${ad.id}: ${(error as any).message}`)
      } else {
        synced++
      }
    } catch (error) {
      errors.push(`Ad ${ad.id}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return { synced, errors }
}

function mapDestinationType(metaDestination?: string): string {
  if (!metaDestination) return 'unknown'

  if (INSTANT_FORM_DESTINATIONS.includes(metaDestination as typeof INSTANT_FORM_DESTINATIONS[number])) {
    return 'instant_form'
  }
  if (WEBSITE_DESTINATIONS.includes(metaDestination as typeof WEBSITE_DESTINATIONS[number])) {
    return 'website'
  }
  if (metaDestination === 'APP') {
    return 'app'
  }

  return 'unknown'
}

function mapCreativeType(objectType?: string): string {
  if (!objectType) return 'unknown'

  switch (objectType.toUpperCase()) {
    case 'SHARE':
    case 'PHOTO':
      return 'image'
    case 'VIDEO':
      return 'video'
    case 'CAROUSEL':
    case 'COLLECTION':
      return 'carousel'
    default:
      return 'unknown'
  }
}

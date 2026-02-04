import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { syncAccountObjects } from '@/lib/pipeline/sync-objects'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ accountId: string }> }
) {
  try {
    const { accountId } = await params
    const supabase = createServiceClient()

    // Get the Meta ad account ID from our database
    const { data: account, error: accountError } = await supabase
      .from('ad_accounts')
      .select('meta_ad_account_id')
      .eq('id', accountId)
      .single() as { data: { meta_ad_account_id: string } | null; error: unknown }

    if (accountError || !account) {
      return NextResponse.json(
        { success: false, message: 'Account not found' },
        { status: 404 }
      )
    }

    // Sync campaigns, adsets, and ads from Meta
    const result = await syncAccountObjects(account.meta_ad_account_id)

    return NextResponse.json({
      success: true,
      message: 'Sync completed',
      results: {
        campaigns: result.campaigns,
        adsets: result.adsets,
        ads: result.ads,
      },
    })
  } catch (error) {
    console.error('Sync error:', error)
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Sync failed',
      },
      { status: 500 }
    )
  }
}

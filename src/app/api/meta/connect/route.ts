import { NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import { getMetaClient } from '@/lib/meta/client'

export async function GET() {
  try {
    const supabase = createServiceClient()
    const metaClient = getMetaClient()

    // Fetch ad accounts from Meta
    const metaAccounts = await metaClient.listAdAccounts()

    if (metaAccounts.length === 0) {
      return NextResponse.json({
        success: false,
        message: 'No ad accounts found for this Meta user',
      })
    }

    const results = {
      synced: 0,
      errors: [] as string[],
    }

    // Upsert each account into the database
    for (const account of metaAccounts) {
      // Meta returns account IDs with "act_" prefix, but account_id without it
      const metaAdAccountId = account.account_id || account.id.replace('act_', '')

      const { error } = await (supabase.from('ad_accounts') as any).upsert(
        {
          meta_ad_account_id: metaAdAccountId,
          name: account.name,
          timezone: account.timezone_name || 'UTC',
        },
        {
          onConflict: 'meta_ad_account_id',
        }
      )

      if (error) {
        results.errors.push(`Account ${metaAdAccountId}: ${error.message}`)
      } else {
        results.synced++
      }
    }

    // Redirect to accounts page on success
    if (results.synced > 0) {
      return NextResponse.redirect(new URL('/accounts', process.env.NEXT_PUBLIC_SUPABASE_URL?.replace('54321', '3000') || 'http://localhost:3000'))
    }

    return NextResponse.json({
      success: results.synced > 0,
      message: `Synced ${results.synced} accounts`,
      errors: results.errors,
    })
  } catch (error) {
    console.error('Meta connect error:', error)
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to connect Meta accounts',
      },
      { status: 500 }
    )
  }
}

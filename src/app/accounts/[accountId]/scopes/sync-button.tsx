'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface SyncButtonProps {
  accountId: string
}

export function SyncButton({ accountId }: SyncButtonProps) {
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const router = useRouter()

  const handleSync = async () => {
    setLoading(true)
    setMessage(null)

    try {
      const response = await fetch(`/api/meta/sync/${accountId}`, {
        method: 'POST',
      })

      const data = await response.json()

      if (data.success) {
        setMessage(`Synced ${data.results.campaigns.synced} campaigns, ${data.results.ads.synced} ads`)
        router.refresh()
      } else {
        setMessage(`Error: ${data.message}`)
      }
    } catch (error) {
      setMessage('Failed to sync')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex items-center gap-3">
      <button
        onClick={handleSync}
        disabled={loading}
        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {loading ? 'Syncing...' : 'Sync from Meta'}
      </button>
      {message && (
        <span className={`text-sm ${message.startsWith('Error') ? 'text-red-500' : 'text-green-600'}`}>
          {message}
        </span>
      )}
    </div>
  )
}

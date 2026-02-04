'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface SyncScopeButtonProps {
  scopeId: string
}

export function SyncScopeButton({ scopeId }: SyncScopeButtonProps) {
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const router = useRouter()

  const handleSync = async () => {
    setLoading(true)
    setMessage('Syncing... this may take a minute')

    try {
      const response = await fetch(`/api/pipeline/sync-scope/${scopeId}`, {
        method: 'POST',
      })

      const data = await response.json()

      if (data.success) {
        const { adMetrics, scopeMetrics, scorecards } = data.results
        setMessage(
          `Synced ${adMetrics.synced} ad metrics, ${scopeMetrics.synced} scope metrics, ${scorecards.computed} scorecards`
        )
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
    <div className="flex flex-col items-end gap-2">
      <button
        onClick={handleSync}
        disabled={loading}
        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {loading ? 'Syncing...' : 'Sync Metrics'}
      </button>
      {message && (
        <span className={`text-sm ${message.startsWith('Error') ? 'text-red-500' : 'text-green-600'}`}>
          {message}
        </span>
      )}
    </div>
  )
}

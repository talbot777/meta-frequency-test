import Link from 'next/link'

export default function Home() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-8">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-4">
          ReachHealth
        </h1>
        <p className="text-lg text-gray-600 dark:text-gray-400 max-w-2xl">
          Detect audience saturation, creative monopoly, and exploration health
          in Meta ad accounts before CPL spikes.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl w-full">
        <div className="p-6 bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-800">
          <h3 className="font-semibold text-gray-900 dark:text-white mb-2">
            Saturation Detection
          </h3>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Track daily unique reach to detect saturation before CPL spikes.
          </p>
        </div>

        <div className="p-6 bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-800">
          <h3 className="font-semibold text-gray-900 dark:text-white mb-2">
            Converter vs Explorer
          </h3>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Classify ads by their role to prevent premature pruning of explorers.
          </p>
        </div>

        <div className="p-6 bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-800">
          <h3 className="font-semibold text-gray-900 dark:text-white mb-2">
            Monopoly Prevention
          </h3>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Detect when one ad dominates delivery and starves exploration.
          </p>
        </div>
      </div>

      <Link
        href="/accounts"
        className="px-6 py-3 bg-gray-900 dark:bg-white text-white dark:text-gray-900 rounded-lg font-medium hover:bg-gray-800 dark:hover:bg-gray-100 transition-colors"
      >
        View Accounts
      </Link>
    </div>
  )
}

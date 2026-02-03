'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ReachTrendChart } from '@/components/charts/reach-trend-chart'
import { LeadsTrendChart } from '@/components/charts/leads-trend-chart'
import type { ReachTrendData, LeadsTrendData } from '@/types'

interface Props {
  reachData: ReachTrendData
  leadsData: LeadsTrendData
}

export function ScopeCharts({ reachData, leadsData }: Props) {
  const hasReachData = reachData.daily.length > 0
  const hasLeadsData = leadsData.daily.length > 0

  if (!hasReachData && !hasLeadsData) {
    return (
      <Card>
        <CardContent className="text-center py-12">
          <p className="text-gray-600 dark:text-gray-400">
            No metrics data available yet. Data will appear after the pipeline runs.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Daily Reach</CardTitle>
        </CardHeader>
        <CardContent>
          {hasReachData ? (
            <ReachTrendChart data={reachData} height={250} />
          ) : (
            <div className="h-[250px] flex items-center justify-center text-gray-500">
              No reach data available
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Daily Leads</CardTitle>
        </CardHeader>
        <CardContent>
          {hasLeadsData ? (
            <LeadsTrendChart data={leadsData} height={250} />
          ) : (
            <div className="h-[250px] flex items-center justify-center text-gray-500">
              No leads data available
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

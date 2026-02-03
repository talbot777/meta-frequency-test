'use client'

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts'
import { format, parseISO } from 'date-fns'
import type { ReachTrendData } from '@/types'

interface ReachTrendChartProps {
  data: ReachTrendData
  height?: number
}

export function ReachTrendChart({ data, height = 300 }: ReachTrendChartProps) {
  // Merge daily and 7d avg data by date
  const chartData = data.daily.map(point => {
    const avgPoint = data.sevenDayAvg.find(p => p.date === point.date)
    return {
      date: point.date,
      daily: point.value,
      sevenDayAvg: avgPoint?.value || null,
    }
  })

  const formatXAxis = (dateStr: unknown) => {
    try {
      return format(parseISO(String(dateStr)), 'MMM d')
    } catch {
      return String(dateStr)
    }
  }

  const formatYAxis = (value: number) => {
    if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`
    if (value >= 1000) return `${(value / 1000).toFixed(0)}K`
    return value.toString()
  }

  const formatTooltip = (value: number | undefined) => {
    return value?.toLocaleString() ?? ''
  }

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <LineChart
          data={chartData}
          margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.2} />
          <XAxis
            dataKey="date"
            tickFormatter={formatXAxis}
            tick={{ fontSize: 12, fill: '#6B7280' }}
            stroke="#6B7280"
          />
          <YAxis
            tickFormatter={formatYAxis}
            tick={{ fontSize: 12, fill: '#6B7280' }}
            stroke="#6B7280"
          />
          <Tooltip
            formatter={formatTooltip}
            labelFormatter={formatXAxis}
            contentStyle={{
              backgroundColor: '#1F2937',
              border: '1px solid #374151',
              borderRadius: '8px',
            }}
            labelStyle={{ color: '#F9FAFB' }}
            itemStyle={{ color: '#F9FAFB' }}
          />
          <Legend />
          <Line
            type="monotone"
            dataKey="daily"
            stroke="#3B82F6"
            strokeWidth={2}
            dot={false}
            name="Daily Reach"
          />
          <Line
            type="monotone"
            dataKey="sevenDayAvg"
            stroke="#10B981"
            strokeWidth={2}
            strokeDasharray="5 5"
            dot={false}
            name="7-Day Avg"
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

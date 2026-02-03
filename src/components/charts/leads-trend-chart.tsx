'use client'

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Line,
  ComposedChart,
  Legend,
} from 'recharts'
import { format, parseISO } from 'date-fns'
import type { LeadsTrendData } from '@/types'

interface LeadsTrendChartProps {
  data: LeadsTrendData
  height?: number
}

export function LeadsTrendChart({ data, height = 300 }: LeadsTrendChartProps) {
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

  const formatTooltip = (value: number | undefined) => {
    return value?.toLocaleString() ?? ''
  }

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <ComposedChart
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
          <Bar
            dataKey="daily"
            fill="#8B5CF6"
            name="Daily Leads"
            radius={[4, 4, 0, 0]}
          />
          <Line
            type="monotone"
            dataKey="sevenDayAvg"
            stroke="#F59E0B"
            strokeWidth={2}
            dot={false}
            name="7-Day Avg"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

import { type ReactNode } from 'react'

type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'info' | 'neutral'

interface BadgeProps {
  children: ReactNode
  variant?: BadgeVariant
  className?: string
}

const variantStyles: Record<BadgeVariant, string> = {
  default: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
  success: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
  warning: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
  danger: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
  info: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
  neutral: 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-400',
}

export function Badge({ children, variant = 'default', className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${variantStyles[variant]} ${className}`}
    >
      {children}
    </span>
  )
}

// Specific role badges
export function RoleBadge({ role }: { role: string }) {
  const variants: Record<string, { variant: BadgeVariant; label: string }> = {
    converter: { variant: 'success', label: 'Converter' },
    explorer: { variant: 'info', label: 'Explorer' },
    hybrid: { variant: 'warning', label: 'Hybrid' },
    candidate_kill: { variant: 'danger', label: 'Kill Candidate' },
  }

  const config = variants[role] || { variant: 'neutral', label: role }

  return <Badge variant={config.variant}>{config.label}</Badge>
}

// Alert severity badges
export function SeverityBadge({ severity }: { severity: string }) {
  const variants: Record<string, BadgeVariant> = {
    high: 'danger',
    medium: 'warning',
    low: 'neutral',
  }

  return <Badge variant={variants[severity] || 'default'}>{severity}</Badge>
}

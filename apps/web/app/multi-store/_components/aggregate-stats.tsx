'use client'

import type { ComponentType } from 'react'
import { useLocale } from 'next-intl'
import { Badge, Card, CardPanel } from '@louez/ui'
import {
  ChartColumnSolidIcon,
  ParticipantsSolidIcon,
  ReservationsSolidIcon,
  TrendingDownSolidIcon,
  TrendingUpSolidIcon,
} from '@louez/ui/icons'
import { formatCurrency } from '@louez/utils'
import type { DashboardAccent } from '@/components/dashboard/shared/dashboard-accent'
import { DashboardIconTile } from '@/components/dashboard/shared/dashboard-icon-tile'
import type { MultiStoreMetrics } from '@/lib/dashboard/multi-store-metrics'
import { formatCount, formatTrendPercent } from './format'

interface AggregateStatsProps {
  metrics: MultiStoreMetrics
  translations: {
    totalRevenue: string
    reservations: string
    pending: string
    customers: string
    newCustomers: string
  }
  vsPreviousPeriod: string
}

interface StatCardProps {
  title: string
  value: string
  change?: number
  changeLabel?: string
  icon: ComponentType<{ className?: string }>
  accent: DashboardAccent
  subtitle?: string
}

/**
 * The dashboard's KPI tile (`DashboardStatCard`: Glass icon tile, same type
 * scale), with its trend pill formatted in the reader's locale.
 */
function StatCard({ title, value, change, changeLabel, icon, accent, subtitle }: StatCardProps) {
  const locale = useLocale()

  return (
    <Card className="h-full">
      <CardPanel className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="text-muted-foreground min-w-0 text-xs font-medium sm:text-sm">{title}</p>
          <DashboardIconTile icon={icon} accent={accent} size="sm" />
        </div>
        <div className="space-y-1">
          <span className="block text-xl leading-tight font-bold tracking-tight tabular-nums sm:text-2xl">
            {value}
          </span>
          {subtitle && <p className="text-muted-foreground truncate text-xs">{subtitle}</p>}
          {change !== undefined && (
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <Badge
                variant={change > 0 ? 'success' : change < 0 ? 'failed' : 'expired'}
                className="gap-0.5 tabular-nums"
              >
                {change > 0 ? <TrendingUpSolidIcon /> : change < 0 ? <TrendingDownSolidIcon /> : null}
                {formatTrendPercent(change, locale)}
              </Badge>
              {changeLabel && (
                <span className="text-muted-foreground text-xs">{changeLabel}</span>
              )}
            </div>
          )}
        </div>
      </CardPanel>
    </Card>
  )
}

export function AggregateStats({ metrics, translations, vsPreviousPeriod }: AggregateStatsProps) {
  const locale = useLocale()

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <StatCard
        title={translations.totalRevenue}
        value={formatCurrency(metrics.totalRevenue)}
        change={metrics.revenueGrowth}
        changeLabel={vsPreviousPeriod}
        icon={ChartColumnSolidIcon}
        accent="success"
      />
      <StatCard
        title={translations.reservations}
        value={formatCount(metrics.totalReservations, locale)}
        subtitle={metrics.pendingReservations > 0 ? `(${formatCount(metrics.pendingReservations, locale)} ${translations.pending})` : undefined}
        icon={ReservationsSolidIcon}
        accent="progress"
      />
      <StatCard
        title={translations.customers}
        value={formatCount(metrics.totalCustomers, locale)}
        subtitle={metrics.newCustomers > 0 ? `(+${formatCount(metrics.newCustomers, locale)} ${translations.newCustomers})` : undefined}
        icon={ParticipantsSolidIcon}
        accent="submitted"
      />
    </div>
  )
}

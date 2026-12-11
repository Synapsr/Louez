'use client'

import { useState, useMemo, useEffect, useId } from 'react'
import { useLocale } from 'next-intl'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import type { TooltipContentProps } from 'recharts'
import type { NameType, ValueType, Payload } from 'recharts/types/component/DefaultTooltipContent'
import { ChartColumnIcon } from '@louez/ui/icons'
import { Eye, EyeOff } from 'lucide-react'
import { DashboardEmptyState } from '@/components/dashboard/shared/dashboard-empty-state'
import { DashboardSectionCard } from '@/components/dashboard/shared/dashboard-section-card'
import { cn, formatCurrency } from '@louez/utils'
import type { StoreRevenueTrend } from '@/lib/dashboard/multi-store-metrics'

interface StoresRevenueChartProps {
  data: StoreRevenueTrend[]
  storeNames: string[]
  /** Store name → the currency its revenue is in. */
  storeCurrencies: Record<string, string>
  translations: {
    title: string
    description: string
  }
  emptyMessage?: string
}

/**
 * Series colours from the theme (the primary, the reservation status fills,
 * then chart-2), so they follow light and dark mode: eight distinct hues in
 * the back office (ink, green, amber, violet, red, blue, stone, teal). The
 * areas are washed out by their gradient.
 */
const CHART_COLORS = [
  { stroke: 'var(--primary)' },
  { stroke: 'var(--reservation-confirmed)' },
  { stroke: 'var(--reservation-pending)' },
  { stroke: 'var(--reservation-quote)' },
  { stroke: 'var(--reservation-cancelled)' },
  { stroke: 'var(--reservation-ongoing)' },
  { stroke: 'var(--reservation-completed)' },
  { stroke: 'var(--chart-2)' },
]

interface StoreLegendItemProps {
  index: number
  name: string
  color: string
  isVisible: boolean
  totalRevenue: number
  currency: string
  onToggle: () => void
}

function StoreLegendItem({
  index,
  name,
  color,
  isVisible,
  totalRevenue,
  currency,
  onToggle,
}: StoreLegendItemProps) {
  return (
    <button
      type="button"
      data-demo-store-toggle={index}
      aria-pressed={isVisible}
      onClick={onToggle}
      title={name}
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-m',
        'corner-l px-l py-m',
        'text-body-m font-medium',
        'outline-hidden transition-colors',
        'focus-visible:ring-ring/40 focus-visible:ring-[3px]',
        isVisible
          ? 'bg-muted hover:bg-well-hover'
          : 'text-muted-foreground hover:bg-muted/60'
      )}
    >
      <span
        className={cn(
          'size-2.5 shrink-0 corner-full transition-opacity',
          !isVisible && 'opacity-30'
        )}
        style={{ backgroundColor: color }}
      />
      <span className="flex min-w-0 flex-col items-start gap-xxs">
        <span className={cn('max-w-60 truncate', !isVisible && 'line-through')}>
          {name}
        </span>
        <span className="text-muted-foreground text-body-s tabular-nums">
          {formatCurrency(totalRevenue, currency)}
        </span>
      </span>
      {isVisible ? (
        <Eye className="text-muted-foreground ml-xs size-3.5 shrink-0" />
      ) : (
        <EyeOff className="ml-xs size-3.5 shrink-0" />
      )}
    </button>
  )
}

export function StoresRevenueChart({
  data,
  storeNames,
  storeCurrencies,
  translations,
  emptyMessage = 'No data available',
}: StoresRevenueChartProps) {
  // Filter stores with at least some revenue during the period
  const storesWithRevenue = useMemo(() => {
    return storeNames.filter((name) =>
      data.some((d) => (d[name] as number) > 0)
    )
  }, [storeNames, data])

  const [visibleStores, setVisibleStores] = useState<Set<string>>(
    () => new Set(storesWithRevenue)
  )
  const locale = useLocale()
  // SVG ids cannot hold spaces, parentheses or quotes (a store named "Test (Option)"
  // broke `url(#…)` and filled its area black): the gradients go by index.
  const gradientPrefix = `store-gradient-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  // Update visible stores when storesWithRevenue changes
  useEffect(() => {
    setVisibleStores(new Set(storesWithRevenue))
  }, [storesWithRevenue])

  const hasData = storesWithRevenue.length > 0
  const currencyOf = (name: string) => storeCurrencies[name] ?? 'EUR'
  // One axis unit and one total only when the stores shown share a currency.
  const sharedCurrency = useMemo(() => {
    const currencies = new Set(storesWithRevenue.map((name) => storeCurrencies[name] ?? 'EUR'))
    return currencies.size === 1 ? [...currencies][0] : null
  }, [storesWithRevenue, storeCurrencies])
  // Axis like Analyses: "14 k €" in French, compact, in the shared currency.
  const axisFormat = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        ...(sharedCurrency ? { style: 'currency' as const, currency: sharedCurrency } : {}),
        notation: 'compact',
        maximumFractionDigits: 2,
      }),
    [locale, sharedCurrency]
  )

  const visibleStoreNames = useMemo(
    () => storesWithRevenue.filter((name) => visibleStores.has(name)),
    [storesWithRevenue, visibleStores]
  )

  // Calculate total revenue for each store
  const storeTotals = useMemo(() => {
    return storesWithRevenue.reduce(
      (acc, name) => {
        acc[name] = data.reduce((sum, d) => sum + ((d[name] as number) || 0), 0)
        return acc
      },
      {} as Record<string, number>
    )
  }, [storesWithRevenue, data])

  const toggleStore = (name: string) => {
    setVisibleStores((prev) => {
      const next = new Set(prev)
      if (next.has(name)) {
        if (next.size > 1) {
          next.delete(name)
        }
      } else {
        next.add(name)
      }
      return next
    })
  }

  const getColor = (index: number) => CHART_COLORS[index % CHART_COLORS.length]
  const gradientId = (index: number) => `${gradientPrefix}-${index}`

  if (!hasData) {
    return (
      <DashboardSectionCard
        title={translations.title}
        description={translations.description}
        icon={ChartColumnIcon}
        accent="success"
      >
        <DashboardEmptyState
          icon={ChartColumnIcon}
          description={emptyMessage}
          className="h-[300px]"
        />
      </DashboardSectionCard>
    )
  }

  return (
    <DashboardSectionCard
      title={translations.title}
      description={translations.description}
      icon={ChartColumnIcon}
      accent="success"
      contentClassName="space-y-4"
    >
        {/* Interactive Legend */}
        <div className="flex flex-wrap gap-m">
          {storesWithRevenue.map((name) => {
            const originalIndex = storeNames.indexOf(name)
            return (
              <StoreLegendItem
                key={name}
                index={originalIndex}
                name={name}
                color={getColor(originalIndex).stroke}
                isVisible={visibleStores.has(name)}
                totalRevenue={storeTotals[name]}
                currency={currencyOf(name)}
                onToggle={() => toggleStore(name)}
              />
            )
          })}
        </div>

        {/* Chart */}
        <div className="h-64 w-full sm:h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={data}
              margin={{
                top: 10,
                right: 10,
                left: 0,
                bottom: 0,
              }}
            >
              <defs>
                {visibleStoreNames.map((name) => {
                  const originalIndex = storeNames.indexOf(name)
                  const colors = getColor(originalIndex)
                  return (
                    <linearGradient
                      key={name}
                      id={gradientId(originalIndex)}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="5%" stopColor={colors.stroke} stopOpacity={0.18} />
                      <stop offset="95%" stopColor={colors.stroke} stopOpacity={0} />
                    </linearGradient>
                  )
                })}
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border)"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={false}
                minTickGap={16}
              />
              <YAxis
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={false}
                width={64}
                tickFormatter={(value: number) => axisFormat.format(value)}
              />
              <Tooltip
                content={({ active, payload, label }: TooltipContentProps<ValueType, NameType>) => {
                  if (active && payload && payload.length) {
                    const total = payload.reduce(
                      (sum: number, entry: Payload<ValueType, NameType>) => sum + ((entry.value as number) || 0),
                      0
                    )
                    return (
                      <div className="bg-background corner-m edge-s p-l shadow-raised">
                        <p className="mb-m font-medium">{label}</p>
                        <div className="space-y-s">
                          {payload.map((entry: Payload<ValueType, NameType>, index: number) => (
                            <div
                              key={index}
                              className="flex items-center justify-between gap-xl text-body-m"
                            >
                              <span className="flex items-center gap-m">
                                <span
                                  className="size-2.5 shrink-0 corner-full"
                                  style={{ backgroundColor: entry.stroke }}
                                />
                                <span className="text-muted-foreground">
                                  {entry.name}
                                </span>
                              </span>
                              <span className="font-medium tabular-nums">
                                {formatCurrency(entry.value as number, currencyOf(String(entry.name)))}
                              </span>
                            </div>
                          ))}
                          {payload.length > 1 && sharedCurrency && (
                            <>
                              <div className="edge-t-s my-s" />
                              <div className="flex items-center justify-between gap-xl text-body-m font-medium">
                                <span>Total</span>
                                <span className="tabular-nums">
                                  {formatCurrency(total, sharedCurrency)}
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )
                  }
                  return null
                }}
              />
              {visibleStoreNames.map((name) => {
                const originalIndex = storeNames.indexOf(name)
                const colors = getColor(originalIndex)
                return (
                  <Area
                    key={name}
                    type="monotone"
                    dataKey={name}
                    stroke={colors.stroke}
                    strokeWidth={2}
                    fill={`url(#${gradientId(originalIndex)})`}
                fillOpacity={1}
                    dot={false}
                    activeDot={{
                      r: 4,
                      strokeWidth: 2,
                      stroke: colors.stroke,
                      fill: 'var(--background)',
                    }}
                  />
                )
              })}
            </AreaChart>
          </ResponsiveContainer>
        </div>
    </DashboardSectionCard>
  )
}

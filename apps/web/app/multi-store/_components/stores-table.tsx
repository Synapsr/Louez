'use client'

import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { Badge, Button } from '@louez/ui'
import { Avatar, AvatarFallback, AvatarImage } from '@louez/ui'
import { StoreIcon, TrendingDownSolidIcon, TrendingUpSolidIcon } from '@louez/ui/icons'
import { formatCurrency } from '@louez/utils'
import {
  ExternalLink,
  Crown,
  Sparkles,
  AlertTriangle,
  Zap,
} from 'lucide-react'
import { DashboardSectionCard } from '@/components/dashboard/shared/dashboard-section-card'
import { useInstanceConfig } from '@/components/instance-provider'
import type { StorePerformance } from '@/lib/dashboard/multi-store-metrics'
import { setCurrentStoreAction } from '../actions'
import { formatCount, formatTrendPercent } from './format'

interface StoresTableProps {
  stores: StorePerformance[]
  translations: {
    title: string
    store: string
    plan: string
    revenue: string
    change: string
    reservations: string
    pending: string
    customers: string
    goToStore: string
  }
  limitsMap?: Record<string, boolean>
  readOnly?: boolean
}

/** Plan pills in the dashboard's badge palette; never wraps. */
const PLAN_BADGES: Record<string, { variant: 'progress' | 'review' | 'success'; icon: React.ReactNode }> = {
  pro: { variant: 'progress', icon: <Sparkles /> },
  ultra: { variant: 'review', icon: <Crown /> },
  pay_as_you_go: { variant: 'success', icon: <Zap /> },
}

function PlanBadge({ planSlug, planName }: { planSlug: string; planName: string }) {
  const config = PLAN_BADGES[planSlug] || PLAN_BADGES.pay_as_you_go

  return (
    <Badge variant={config.variant} className="max-w-full max-sm:text-xs">
      {config.icon}
      <span className="truncate">{planName}</span>
    </Badge>
  )
}

function ChangeIndicator({ change }: { change: number }) {
  const locale = useLocale()

  return (
    <Badge
      variant={change > 0 ? 'success' : change < 0 ? 'failed' : 'expired'}
      className="gap-0.5 tabular-nums"
    >
      {change > 0 ? <TrendingUpSolidIcon /> : change < 0 ? <TrendingDownSolidIcon /> : null}
      {formatTrendPercent(change, locale)}
    </Badge>
  )
}

export function StoresTable({ stores, translations, limitsMap = {}, readOnly = false }: StoresTableProps) {
  const router = useRouter()
  const locale = useLocale()
  // Plans only exist on an instance that bills its stores.
  const { billingEnabled } = useInstanceConfig()

  const handleStoreClick = async (storeId: string) => {
    if (readOnly) return
    await setCurrentStoreAction(storeId)
    router.push('/dashboard')
    router.refresh()
  }

  return (
    <DashboardSectionCard title={translations.title} icon={StoreIcon} accent="primary">
      {/* Phones: the plan moves under the store name and the amounts tighten,
          so every remaining column fits without sideways scrolling. */}
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="h-10 px-2 pl-0 font-medium">{translations.store}</th>
              {billingEnabled && (
                <th className="hidden h-10 px-2 font-medium sm:table-cell">{translations.plan}</th>
              )}
              <th className="h-10 px-2 text-right font-medium whitespace-nowrap">{translations.revenue}</th>
              <th className="hidden h-10 px-2 text-right font-medium whitespace-nowrap sm:table-cell">{translations.reservations}</th>
              <th className="hidden h-10 px-2 text-right font-medium whitespace-nowrap md:table-cell">{translations.customers}</th>
              <th className="h-10 px-2 pr-0 text-right font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {stores.map((store) => (
              <tr
                key={store.storeId}
                data-demo-store={store.storeId}
                className="group hover:bg-muted/50 transition-colors"
              >
                <td className="w-full max-w-0 py-3 pr-2">
                  <div className="flex items-center gap-2.5 sm:gap-3">
                    <Avatar className="size-8 shrink-0 sm:size-9">
                      <AvatarImage src={store.logoUrl || undefined} alt={store.storeName} />
                      <AvatarFallback className="bg-primary/10 text-primary-ink text-xs font-semibold">
                        {store.storeName.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 space-y-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-medium" title={store.storeName}>
                          {store.storeName}
                        </span>
                        {limitsMap[store.storeId] && (
                          <AlertTriangle className="text-badge-pending-foreground size-4 shrink-0" />
                        )}
                      </div>
                      {billingEnabled && (
                        <div className="flex min-w-0 sm:hidden">
                          <PlanBadge planSlug={store.planSlug} planName={store.planName} />
                        </div>
                      )}
                    </div>
                  </div>
                </td>
                {billingEnabled && (
                  <td className="hidden px-2 py-3 sm:table-cell">
                    <PlanBadge planSlug={store.planSlug} planName={store.planName} />
                  </td>
                )}
                <td className="px-2 py-3 text-right">
                  <div className="flex flex-col items-end gap-1">
                    <span className="font-medium whitespace-nowrap tabular-nums">{formatCurrency(store.revenue)}</span>
                    <ChangeIndicator change={store.revenueChange} />
                  </div>
                </td>
                <td className="hidden px-2 py-3 text-right sm:table-cell">
                  <div className="space-y-0.5">
                    <span className="font-medium tabular-nums">{formatCount(store.reservations, locale)}</span>
                    {store.pendingReservations > 0 && (
                      <p className="text-muted-foreground text-xs whitespace-nowrap">
                        ({formatCount(store.pendingReservations, locale)} {translations.pending})
                      </p>
                    )}
                  </div>
                </td>
                <td className="hidden px-2 py-3 text-right md:table-cell">
                  <span className="font-medium tabular-nums">{formatCount(store.customers, locale)}</span>
                </td>
                <td className="py-3 pr-0 pl-2 text-right">
                  <Button
                    variant="outline"
                    disabled={readOnly}
                    onClick={() => handleStoreClick(store.storeId)}
                    className="group/btn text-primary-ink max-sm:px-3"
                  >
                    {translations.goToStore}
                    <ExternalLink className="hidden h-3.5 w-3.5 transition-transform group-hover/btn:translate-x-0.5 sm:block" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </DashboardSectionCard>
  )
}

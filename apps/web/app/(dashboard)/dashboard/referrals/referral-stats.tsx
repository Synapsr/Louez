'use client'

import { Users, BadgeCheck, Gift, Wallet } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Card } from '@louez/ui'
import { IconTile } from '@louez/ui/components/icon-tile'
import { formatCurrency } from '@/lib/utils'
import { useFormatLocale } from '@/hooks/use-format-locale'
import { DashboardStatCard } from '@/components/dashboard/shared/dashboard-stat-card'
import type { ReferralStats as Stats } from './actions'

interface ReferralStatsProps {
  stats: Stats
}

export function ReferralStats({ stats }: ReferralStatsProps) {
  const { intl: formatLocale } = useFormatLocale()
  const t = useTranslations('dashboard.referrals.stats')
  const currency = stats.currency.toUpperCase()

  const earnedValue = formatCurrency(stats.rewardValueCents / 100, currency, formatLocale)
  const remainingValue = formatCurrency(
    stats.freeReservationsRemainingValueCents / 100,
    currency,
    formatLocale,
  )

  const cards = [
    {
      title: t('totalReferrals'),
      value: stats.total,
      subtitle: null,
      icon: Users,
    },
    {
      title: t('qualified'),
      value: stats.qualified,
      subtitle: null,
      icon: BadgeCheck,
    },
    {
      title: t('freeReservationsEarned'),
      value: stats.freeReservationsEarned,
      subtitle: t('valueEarned', { value: earnedValue }),
      icon: Gift,
    },
  ]

  return (
    <div className="space-y-xl">
      {/* Remaining balance — the "what do I have right now" headline, for impact. */}
      <Card variant="inset" className="p-xxl">
        <div className="flex items-center gap-xl">
          <IconTile size="xl" shape="round" variant="key">
            <Wallet className="size-6" />
          </IconTile>
          <div className="min-w-0">
            <p className="text-body-m font-medium text-muted-foreground">
              {t('remainingTitle')}
            </p>
            <p className="text-display-xs font-heavy">
              {stats.freeReservationsRemaining}
            </p>
            <p className="mt-xxs text-body-s text-muted-foreground">
              {t('valueRemaining', { value: remainingValue })}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-xl sm:grid-cols-3">
        {cards.map((card) => (
          <DashboardStatCard
            key={card.title}
            title={card.title}
            value={card.value}
            icon={card.icon}
            subtitle={card.subtitle ?? undefined}
          />
        ))}
      </div>
    </div>
  )
}

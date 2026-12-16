'use client'

import { useState } from 'react'

import Link from 'next/link'

import { motion } from 'framer-motion'
import {
  ArrowRight,
  BadgePercent,
  CreditCard,
  MessagesSquare,
  Phone,
  PhoneCall,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@louez/ui'
import { IconTile } from '@louez/ui/components/icon-tile'
import {
  RadioCard,
  RadioCardAside,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardTitle,
} from '@louez/ui/components/radio-card'
import { TriangleAlertIcon } from '@louez/ui/icons'
import { cn } from '@louez/utils'

import { createAiCreditTopupCheckout } from '@/app/(dashboard)/dashboard/ai-assistant/credit-actions'
import type { AiCreditsOffer } from '@/components/dashboard/ai-credits/util.ai-credits-offer'
import type { AiCreditPackage } from '@/lib/plans'
import { BillingFillIcon } from "@louez/ui/icons/fill";

type AiCreditsTopupModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  packages: AiCreditPackage[]
  /** Where Stripe returns after checkout (defaults to the AI assistant page). */
  returnPath?: string
  /** Flat voice tariff (credits/min) — powers the "minutes of calls" line. */
  voiceCreditsPerMinute?: number | null
  /** Monthly number rental in credits — powers the "months of number" line. */
  numberRentalCredits?: number | null
  /** A plan that includes more monthly credits than the store's: suggested above the packs. */
  upgrade?: AiCreditsOffer | null
}

/**
 * Recharge dialog: packs on the left, and on the right a live "what you get"
 * panel for the selected pack — concrete equivalences (advisor conversations,
 * voice minutes, months of number rental) plus the per-credit price and the
 * savings vs the smallest pack, so bigger packs sell themselves on facts.
 */
export function AiCreditsTopupModal({
  open,
  onOpenChange,
  packages,
  returnPath,
  voiceCreditsPerMinute,
  numberRentalCredits,
  upgrade,
}: AiCreditsTopupModalProps) {
  const t = useTranslations('dashboard.aiCredits.topup')
  const tUpsell = useTranslations('dashboard.aiCredits.upsell')
  const locale = useLocale()
  // Default to the middle pack (a mild "recommended" nudge).
  const popularIndex =
    packages.length > 0 ? Math.floor((packages.length - 1) / 2) : 0
  const [selectedIndex, setSelectedIndex] = useState(popularIndex)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selected = packages[selectedIndex]

  // Credit packs are charged in EUR end-to-end (checkout, auto-top-up).
  const formatPrice = (cents: number) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'EUR',
    }).format(cents / 100)

  const formatUnitPrice = (cents: number) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    }).format(cents / 100)

  // Degressivity is measured against the least favorable pack (highest price
  // per credit), so every other pack shows an honest "-X%".
  const worstUnitCents = Math.max(
    ...packages.map((p) => p.priceCents / p.credits),
  )
  const savingsFor = (pkg: AiCreditPackage) => {
    const unit = pkg.priceCents / pkg.credits
    const percent = Math.round((1 - unit / worstUnitCents) * 100)
    return percent >= 1 ? percent : null
  }

  const handlePurchase = async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await createAiCreditTopupCheckout(
        selectedIndex,
        locale,
        returnPath,
      )
      if (result.success && result.url) {
        window.location.href = result.url
      } else {
        setError(result.error || t('errors.generic'))
      }
    } catch {
      setError(t('errors.generic'))
    } finally {
      setLoading(false)
    }
  }

  // Alternatives, not a bundle: each tile shows how far the pack goes if spent
  // entirely on that usage, with its exchange rate as the fine print.
  const valueRows = selected
    ? [
        {
          icon: MessagesSquare,
          headline: t('valueConversations', { count: selected.credits }),
          rate: t('rateConversations'),
        },
        voiceCreditsPerMinute
          ? {
              icon: PhoneCall,
              headline: t('valueMinutes', {
                count: Math.floor(selected.credits / voiceCreditsPerMinute),
              }),
              rate: t('rateMinutes', { credits: voiceCreditsPerMinute }),
            }
          : null,
        numberRentalCredits
          ? {
              icon: Phone,
              headline: t('valueNumberMonths', {
                count: Math.floor(selected.credits / numberRentalCredits),
              }),
              rate: t('rateNumber', { credits: numberRentalCredits }),
            }
          : null,
      ].filter(
        (row): row is { icon: typeof Phone; headline: string; rate: string } =>
          Boolean(row),
      )
    : []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader sky="prune" layout="hero" heroKey={<BillingFillIcon />}>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <DialogPanel>
          {/* The same nudge as the SMS recharge: a plan that includes credits
              every month, before paying for a pack. */}
          {upgrade && (
            <Alert variant="info" role={undefined} className="mt-m mb-m">
              <Sparkles />
              <AlertTitle>{tUpsell('didYouKnow')}</AlertTitle>
              <AlertDescription>
                {tUpsell('benefit', { plan: upgrade.name, count: upgrade.monthlyCredits })}
              </AlertDescription>
              <AlertAction>
                <Button
                  variant="outline"
                  size="sm"
                  render={<Link href="/dashboard/settings/subscription" />}
                >
                  {tUpsell.rich('upgrade', { plan: upgrade.name, mark: (chunks) => chunks })}
                  <ArrowRight aria-hidden />
                </Button>
              </AlertAction>
            </Alert>
          )}
          <div className="grid gap-xl pt-m sm:grid-cols-[1fr_240px]">
            {/* Packs */}
            <RadioCardGroup
              aria-label={t('title')}
              value={selectedIndex}
              onValueChange={(value) => setSelectedIndex(Number(value))}
              density="row"
              className="content-start"
            >
              {packages.map((pkg, index) => {
                const isSelected = index === selectedIndex
                const savings = savingsFor(pkg)
                return (
                  <RadioCard
                    key={`${pkg.credits}-${pkg.priceCents}`}
                    value={index}
                    className="gap-l corner-l p-xl"
                  >
                    <RadioCardContent className="gap-zero">
                      <RadioCardTitle className="flex flex-wrap items-center gap-m font-regular">
                        <span
                          className={cn(
                            'text-body-l font-heavy tabular-nums',
                            isSelected && 'text-primary',
                          )}
                        >
                          {pkg.credits}
                        </span>
                        <span className="text-muted-foreground text-body-s">
                          {t('credits')}
                        </span>
                        {index === popularIndex && (
                          <Badge variant="info" size="xs">
                            {t('popular')}
                          </Badge>
                        )}
                      </RadioCardTitle>
                      <RadioCardDescription className="text-body-s tabular-nums">
                        {t('perCredit', {
                          amount: formatUnitPrice(
                            pkg.priceCents / pkg.credits,
                          ),
                        })}
                      </RadioCardDescription>
                    </RadioCardContent>
                    <RadioCardAside className="text-end font-regular">
                      <span
                        className={cn(
                          'block font-heavy',
                          isSelected && 'text-primary',
                        )}
                      >
                        {formatPrice(pkg.priceCents)}
                      </span>
                      {savings !== null && (
                        <span className={cn(
                          'flex items-center justify-end gap-xxs',
                          'text-body-s font-medium',
                          'text-primary',
                        )}>
                          <BadgePercent className="h-3 w-3" />
                          {t('savings', { percent: savings })}
                        </span>
                      )}
                    </RadioCardAside>
                  </RadioCard>
                )
              })}
            </RadioCardGroup>

            {/* What the selected pack represents. The "or" separators make it
                unambiguous these are ALTERNATIVE ways to spend the same
                credits, each with its exchange rate as fine print. Keyed on the
                selection so a pack change softly fades the numbers in. */}
            <div className="bg-muted flex flex-col corner-l edge-s p-xl">
              <p className="text-body-m font-heavy">{t('valueTitle')}</p>
              <p className="text-muted-foreground mt-xxs text-body-s">
                {t('valueIntro')}
              </p>
              <motion.div
                key={selectedIndex}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
                className="mt-l space-y-s"
              >
                {valueRows.map((row, index) => (
                  <div key={row.rate}>
                    {index > 0 && (
                      <div className="flex items-center gap-m pb-s">
                        <div className="bg-border h-px flex-1" />
                        <span className="text-muted-foreground text-body-xs font-medium uppercase">
                          {t('valueOr')}
                        </span>
                        <div className="bg-border h-px flex-1" />
                      </div>
                    )}
                    <div className="flex items-center gap-l">
                      <IconTile size="sm">
                        <row.icon />
                      </IconTile>
                      <div className="min-w-0">
                        <p className="text-body-m font-heavy tabular-nums">
                          {row.headline}
                        </p>
                        <p className="text-muted-foreground text-body-s tabular-nums">
                          {row.rate}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </motion.div>
              <div className={cn(
                'flex items-start gap-m',
                'mt-auto edge-t-s pt-l',
                'text-body-s',
                'text-muted-foreground',
              )}>
                <ShieldCheck className="mt-xxs h-3.5 w-3.5 shrink-0" />
                {t('noExpiry')}
              </div>
            </div>
          </div>

          {error && (
            <Alert variant="error" className="mt-xl">
              <TriangleAlertIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex gap-l pt-xl">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="flex-1"
              disabled={loading}
            >
              {t('cancel')}
            </Button>
            <Button
              type="button"
              onClick={handlePurchase}
              isPending={loading}
              pendingContent={t('processing')}
              disabled={!selected}
              className="flex-1 transition-transform duration-150 ease-out active:scale-[0.96]"
            >
              <CreditCard data-slot="icon" />
              {selected
                ? t('pay', { amount: formatPrice(selected.priceCents) })
                : t('pay', { amount: '—' })}
            </Button>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  )
}

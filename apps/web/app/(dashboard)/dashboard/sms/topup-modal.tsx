'use client'

import { useState } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import Link from 'next/link'
import { CreditCard, Sparkles, Check, X, ArrowRight } from 'lucide-react'

import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@louez/ui'
import { Button } from '@louez/ui'
import { cn } from '@louez/utils'

import { DashboardIconTile } from '@/components/dashboard/shared/dashboard-icon-tile'
import { SMS_TOPUP_PACKAGES } from '@/lib/sms/sms-topup.constants'

import { createTopupCheckout } from './actions'

interface TopupModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  priceCents: number
  planSlug: string
}

// Plan details for comparison
const PLAN_DETAILS = {
  pro: { smsIncluded: 50, topupPrice: '0,15€', price: 29 },
  ultra: { smsIncluded: 500, topupPrice: '0,07€', price: 79 },
}

export function TopupModal({ open, onOpenChange, priceCents, planSlug }: TopupModalProps) {
  const t = useTranslations('dashboard.sms.topup')
  const tCommon = useTranslations('common')
  const locale = useLocale()
  const [selectedPackage, setSelectedPackage] = useState<number>(100)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showUpsell, setShowUpsell] = useState(true)

  const priceEuros = priceCents / 100
  const isPro = planSlug === 'pro'
  const planLabel =
    planSlug === 'pay_as_you_go'
      ? 'Pay as you go'
      : planSlug.charAt(0).toUpperCase() + planSlug.slice(1)

  const handlePurchase = async () => {
    setLoading(true)
    setError(null)

    try {
      const result = await createTopupCheckout(selectedPackage, locale)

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

  const formatPrice = (cents: number) => {
    return (cents / 100).toFixed(2).replace('.', ',') + '€'
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        <DialogHeader sky="green">
          <DialogIcon tone="primary">
            <CreditCard />
          </DialogIcon>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {t('description', {
              price: priceEuros.toFixed(2).replace('.', ','),
              plan: planLabel,
            })}
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div className="space-y-4 pt-2">
            {/* Upsell banner for Pro users */}
            {isPro && showUpsell && (
              <div className="relative overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-r from-primary/5 via-primary/8 to-primary/5 p-3.5">
                <button
                  type="button"
                  onClick={() => setShowUpsell(false)}
                  aria-label={tCommon('close')}
                  className="absolute right-2.5 top-2.5 rounded-full p-1 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
                <div className="flex items-start gap-3 pr-6">
                  <DashboardIconTile
                    icon={Sparkles}
                    accent="primary"
                    size="sm"
                    className="mt-0.5"
                  />
                  <div className="flex-1 space-y-2">
                    <p className="text-sm font-medium text-primary">{t('upsell.didYouKnow')}</p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {t('upsell.ultraBenefit', {
                        price: PLAN_DETAILS.ultra.topupPrice,
                        count: PLAN_DETAILS.ultra.smsIncluded,
                      })}
                    </p>
                    <Button
                      variant="outline"
                      className="h-7 border-primary/20 text-xs hover:bg-primary/5 hover:text-primary"
                      render={<Link href="/dashboard/settings/subscription" />}
                    >
                      {t('upsell.upgradeToUltra')}
                      <ArrowRight className="ml-1.5 h-3 w-3" />
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Package selection */}
            <div className="grid grid-cols-2 gap-3">
              {SMS_TOPUP_PACKAGES.map((pkg) => {
                const totalCents = pkg * priceCents
                const isSelected = selectedPackage === pkg
                const isPopular = pkg === 100

                return (
                  <button
                    key={pkg}
                    onClick={() => setSelectedPackage(pkg)}
                    className={cn(
                      'relative flex flex-col items-center justify-center rounded-xl border p-4 transition-all',
                      isSelected
                        ? 'border-primary bg-gradient-to-br from-primary/5 to-primary/10 shadow-sm shadow-primary/10'
                        : 'border-border bg-card hover:border-primary/30 hover:shadow-sm',
                    )}
                  >
                    {isPopular && (
                      <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-medium text-primary-foreground shadow-sm">
                        {t('popular')}
                      </span>
                    )}
                    {isSelected && (
                      <div className="absolute right-2 top-2">
                        <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary">
                          <Check className="h-3 w-3 text-primary-foreground" />
                        </div>
                      </div>
                    )}
                    <span className={cn('text-2xl font-bold', isSelected && 'text-primary')}>
                      {pkg}
                    </span>
                    <span className="text-xs text-muted-foreground">SMS</span>
                    <span className={cn('mt-2 font-semibold', isSelected && 'text-primary')}>
                      {formatPrice(totalCents)}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Info message */}
            <div className="flex items-start gap-2.5 rounded-xl border border-primary/10 bg-primary/5 p-3">
              <div className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-primary/10">
                <Sparkles className="h-3 w-3 text-primary" />
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{t('info')}</p>
            </div>

            {/* Error message */}
            {error && (
              <div className="rounded-lg bg-destructive/10 p-3">
                <p className="text-sm text-destructive">{error}</p>
              </div>
            )}
          </div>
        </DialogPanel>

        <DialogFooter variant="stacked">
          <Button
            variant="ghost"
            size="lg"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            {t('cancel')}
          </Button>
          <Button
            size="xl"
            onClick={handlePurchase}
            isPending={loading}
            pendingContent={t('processing')}
            className="shadow-sm shadow-primary/20"
          >
            <CreditCard data-slot="icon" />
            {t('pay', {
              amount: formatPrice(selectedPackage * priceCents),
            })}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  )
}

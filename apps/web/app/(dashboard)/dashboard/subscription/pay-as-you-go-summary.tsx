'use client'

import { ZapSolidIcon } from '@louez/ui/icons'
import { useState, useTransition } from 'react'

import Link from 'next/link'

import {
  AlertCircle,
  CalendarClock,
  CreditCard,
  Gauge,
  Gift,
  Package,
  Receipt,
  Zap,
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'

import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@louez/ui'

import { PayAsYouGoPricing } from './pay-as-you-go-pricing'

import { openBillingPortal } from './actions'

interface BandSummary {
  from: number
  to: number | null
  priceCents: number
}

interface InvoiceSummary {
  billingMonth: string
  locationCount: number
  grossAmountCents: number
  collectedAtSourceCents: number
  invoicedAmountCents: number
  currency: string
  status: 'open' | 'paid' | 'failed' | 'void'
  paidAt: Date | string | null
}

interface PayAsYouGoSummaryProps {
  billingMonth: string
  locationCount: number
  grossCents: number
  collectedAtSourceCents: number
  dueCents: number
  currency: string
  flatRateCents: number | null
  bands: BandSummary[]
  hasPaymentMethod: boolean
  invoices: InvoiceSummary[]
  freeReservationsRemaining: number
  freeReservationsGranted: number
}

const INVOICE_BADGE_VARIANT: Record<
  InvoiceSummary['status'],
  'success' | 'pending' | 'failed' | 'expired'
> = {
  paid: 'success',
  open: 'pending',
  failed: 'failed',
  void: 'expired',
}

const INVOICE_STATUS_KEY: Record<InvoiceSummary['status'], string> = {
  paid: 'statusPaid',
  open: 'statusOpen',
  failed: 'statusFailed',
  void: 'statusVoid',
}

export function PayAsYouGoSummary({
  billingMonth,
  locationCount,
  grossCents,
  collectedAtSourceCents,
  dueCents,
  currency,
  flatRateCents,
  bands,
  hasPaymentMethod,
  invoices,
  freeReservationsRemaining,
  freeReservationsGranted,
}: PayAsYouGoSummaryProps) {
  const t = useTranslations('dashboard.settings.subscription.payAsYouGo')
  const locale = useLocale()
  const [isPending, startTransition] = useTransition()
  const [portalError, setPortalError] = useState(false)

  const money = (cents: number, code = currency) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code.toUpperCase(),
    }).format(cents / 100)

  // Month boundaries are anchored at 00:00 UTC, so format in UTC to avoid showing
  // the previous day/month to viewers in negative-offset timezones.
  const monthLabel = (yyyymm: string) =>
    new Intl.DateTimeFormat(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${yyyymm}-01T00:00:00Z`))

  const dateLabel = (value: Date | string) =>
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(value))

  // First day of the month following the current billing month (the charge date).
  const [year, month] = billingMonth.split('-').map(Number)
  const nextBillingDate = dateLabel(new Date(Date.UTC(year, month, 1)))

  const handleManageBilling = () => {
    setPortalError(false)
    startTransition(async () => {
      try {
        const result = await openBillingPortal()
        if (result.url) {
          window.location.href = result.url
        } else {
          setPortalError(true)
        }
      } catch {
        setPortalError(true)
      }
    })
  }

  return (
    <div className="space-y-xxl">
      {!hasPaymentMethod && (
        <Alert variant="warning" className="max-w-2xl">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t('noPaymentMethodTitle')}</AlertTitle>
          <AlertDescription>
            <p>{t('noPaymentMethodDescription')}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-l self-start"
              onClick={handleManageBilling}
              isPending={isPending}
            >
              <CreditCard data-slot="icon" />
              {t('addPaymentMethod')}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {portalError && (
        <Alert variant="error">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{t('portalError')}</AlertDescription>
        </Alert>
      )}

      {/* Welcome allowance: free reservations remaining (commission waived). */}
      {freeReservationsRemaining > 0 && (
        <Alert variant="success" className="max-w-2xl">
          <Gift className="h-4 w-4" />
          <AlertTitle>
            {t('freeReservationsTitle', { count: freeReservationsRemaining })}
          </AlertTitle>
          <AlertDescription>
            {t('freeReservationsDescription', {
              remaining: freeReservationsRemaining,
              granted: freeReservationsGranted,
            })}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-xl">
            <div className="space-y-xs">
              <CardTitle className="flex items-center gap-m">
                <Gauge className="h-5 w-5" />
                {t('title')}
              </CardTitle>
              <CardDescription>{t('description')}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-m">
              <Badge className="gap-xs">
                <ZapSolidIcon className="h-3.5 w-3.5" />
                {t('badge')}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                render={<Link href="/dashboard/settings/subscription?plans=1" />}
              >
                <Package className="mr-m h-4 w-4" />
                {t('switchToPlan')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleManageBilling}
                isPending={isPending}
              >
                <CreditCard data-slot="icon" />
                {t('managePayment')}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {locationCount === 0 && (
            <p className="text-muted-foreground mb-xl text-body-m">{t('emptyState')}</p>
          )}

          <div className="grid gap-xl sm:grid-cols-3">
            <div className="corner-m edge-s p-xl">
              <div className="text-muted-foreground flex items-center gap-m text-body-m">
                <CalendarClock className="h-4 w-4" />
                {t('locationsThisMonth')}
              </div>
              <p className="mt-xs text-body-xxl font-heavy">{locationCount}</p>
              <p className="text-muted-foreground mt-xs text-body-s capitalize">
                {monthLabel(billingMonth)}
              </p>
            </div>
            <div className="corner-m edge-s p-xl">
              <div className="text-muted-foreground flex items-center gap-m text-body-m">
                <Receipt className="h-4 w-4" />
                {t('estimatedInvoice')}
              </div>
              <p className="mt-xs text-body-xxl font-heavy">{money(dueCents)}</p>
              <p className="text-muted-foreground mt-xs text-body-s">
                {t('dueOn', { date: nextBillingDate })}
              </p>
            </div>
            <div className="corner-m edge-s p-xl">
              <div className="text-muted-foreground flex items-center gap-m text-body-m">
                <Zap className="h-4 w-4" />
                {t('collectedAtSource')}
              </div>
              <p className="mt-xs text-body-xxl font-heavy">{money(collectedAtSourceCents)}</p>
              <p className="text-muted-foreground mt-xs text-body-s">{t('collectedAtSourceHint')}</p>
            </div>
          </div>

          <p className="text-muted-foreground mt-xl text-body-m">
            {t('billingNote', { gross: money(grossCents) })}
          </p>
        </CardContent>
      </Card>

      {/* Pricing and invoice history side by side: the tariff ladder is narrow, so
          giving it its own column keeps the rates easy to read. Stacks on mobile. */}
      <div className="grid items-start gap-xxl lg:grid-cols-2">
        <PayAsYouGoPricing flatRateCents={flatRateCents} bands={bands} currency={currency} />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-m">
              <Receipt className="h-5 w-5" />
              {t('invoiceHistoryTitle')}
            </CardTitle>
            <CardDescription>{t('invoiceHistoryDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            {invoices.length === 0 ? (
              <p className="text-muted-foreground text-body-m">{t('noInvoicesYet')}</p>
            ) : (
              <ul className="divide-y">
                {invoices.map((invoice) => (
                  <li
                    key={invoice.billingMonth}
                    className="flex flex-wrap items-center justify-between gap-m py-l"
                  >
                    <div className="min-w-0">
                      <p className="font-medium capitalize">{monthLabel(invoice.billingMonth)}</p>
                      <p className="text-muted-foreground text-body-s">
                        {t('invoiceLocations', {
                          count: invoice.locationCount,
                        })}
                        {invoice.paidAt
                          ? ` · ${t('paidOn', { date: dateLabel(invoice.paidAt) })}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-l">
                      <span className="font-medium">
                        {money(invoice.invoicedAmountCents, invoice.currency)}
                      </span>
                      <Badge variant={INVOICE_BADGE_VARIANT[invoice.status]}>
                        {t(INVOICE_STATUS_KEY[invoice.status])}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

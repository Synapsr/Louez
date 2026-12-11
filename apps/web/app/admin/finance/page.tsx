import { connection } from 'next/server'
import { getLocale, getTranslations } from 'next-intl/server'
import { redirect } from 'next/navigation'

import {
  Alert,
  AlertDescription,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@louez/ui'
import { TriangleAlertIcon } from '@louez/ui/icons'

import { DashboardStatCard } from '@/components/dashboard/shared/dashboard-stat-card'
import { requirePlatformBilling } from '@/lib/billing/require-billing'
import { isCurrentUserPlatformAdmin } from '@/lib/platform-admin'
import {
  getPlatformFinance,
  getRecentPlatformFees,
} from '@/lib/pay-as-you-go'

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

function formatMoney(cents: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100)
}

/** `2026-06` -> a localized month label. */
function formatMonth(billingMonth: string, locale: string): string {
  const [year, month] = billingMonth.split('-').map(Number)
  if (!year || !month) return billingMonth
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)))
}

export default async function PlatformFinancePage() {
  // Read LOUEZ_BILLING at request time: before a dynamic API, Cache Components
  // would run this check during the build, which has no LOUEZ_BILLING, and serve a 404.
  await connection()
  requirePlatformBilling()
  // Defense-in-depth: the /admin layout already gates platform-admin access, but the
  // page re-checks so it can never render for a non-admin even if reached directly.
  const isAdmin = await isCurrentUserPlatformAdmin()
  if (!isAdmin) {
    redirect('/dashboard')
  }

  const [t, locale, finance, recent] = await Promise.all([
    getTranslations('dashboard.settings.finance'),
    getLocale(),
    getPlatformFinance(),
    getRecentPlatformFees(50),
  ])

  const { currency } = finance
  const money = (cents: number) => formatMoney(cents, currency, locale)

  // The four figure columns the by-month and by-store tables share.
  const figureHeads = (
    <>
      <TableHead className="text-right">{t('table.rentals')}</TableHead>
      <TableHead className="text-right">{t('table.free')}</TableHead>
      <TableHead className="text-right">{t('table.realized')}</TableHead>
      <TableHead className="text-right">{t('table.pending')}</TableHead>
    </>
  )

  return (
    <div className="space-y-xxl">
      <div>
        <h2 className="text-body-l font-heavy">{t('title')}</h2>
        <p className="text-muted-foreground text-body-m">{t('description')}</p>
      </div>

      {finance.currencies.length > 1 && (
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertDescription>
            {t('multiCurrencyWarning', {
              currency: currency.toUpperCase(),
              currencies: finance.currencies
                .map((c) => c.toUpperCase())
                .join(', '),
            })}
          </AlertDescription>
        </Alert>
      )}

      {/* Headline KPIs */}
      <div className="grid gap-xl sm:grid-cols-2 lg:grid-cols-4">
        <DashboardStatCard
          title={t('kpi.realizedAllTime')}
          value={money(finance.overall.realizedCents)}
          subtitle={t('kpi.realizedHint')}
        />
        <DashboardStatCard
          title={t('kpi.thisMonth', {
            month: formatMonth(finance.currentMonth, locale),
          })}
          value={money(finance.thisMonth.realizedCents)}
        />
        <DashboardStatCard
          title={t('kpi.pending')}
          value={money(finance.overall.pendingCents)}
          subtitle={t('kpi.pendingHint')}
        />
        <DashboardStatCard
          title={t('kpi.reversed')}
          value={money(finance.overall.reversedCents)}
          subtitle={t('kpi.reversedHint')}
        />
      </div>

      {/* Rental counts (all time) */}
      <div className="grid gap-xl sm:grid-cols-2">
        <DashboardStatCard
          title={t('kpi.paidRentals')}
          value={String(finance.overall.reservationCount)}
          subtitle={t('kpi.paidRentalsHint')}
        />
        <DashboardStatCard
          title={t('kpi.freeRentals')}
          value={String(finance.overall.freeCount)}
          subtitle={t('kpi.freeRentalsHint')}
        />
      </div>

      {/* By month */}
      <Card>
        <CardHeader>
          <CardTitle>{t('byMonth.title')}</CardTitle>
          <CardDescription>{t('byMonth.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          {finance.byMonth.length === 0 ? (
            <p className="text-muted-foreground text-body-m">{t('empty')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('table.month')}</TableHead>
                  {figureHeads}
                </TableRow>
              </TableHeader>
              <TableBody>
                {finance.byMonth.map((row) => (
                  <TableRow key={row.billingMonth}>
                    <TableCell className="font-medium">
                      {formatMonth(row.billingMonth, locale)}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.reservationCount}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-right">
                      {row.freeCount}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {money(row.realizedCents)}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-right">
                      {money(row.pendingCents)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* By store */}
      <Card>
        <CardHeader>
          <CardTitle>{t('byStore.title')}</CardTitle>
          <CardDescription>{t('byStore.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          {finance.byStore.length === 0 ? (
            <p className="text-muted-foreground text-body-m">{t('empty')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('table.store')}</TableHead>
                  <TableHead>{t('table.mode')}</TableHead>
                  {figureHeads}
                </TableRow>
              </TableHeader>
              <TableBody>
                {finance.byStore.map((row) => (
                  <TableRow key={row.storeId}>
                    <TableCell className="font-medium">{row.storeName}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {t(`mode.${row.billingMode}`)}
                    </TableCell>
                    <TableCell className="text-right">
                      {row.reservationCount}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-right">
                      {row.freeCount}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {money(row.realizedCents)}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-right">
                      {money(row.pendingCents)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Recent ledger entries */}
      <Card>
        <CardHeader>
          <CardTitle>{t('recent.title')}</CardTitle>
          <CardDescription>{t('recent.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <p className="text-muted-foreground text-body-m">{t('empty')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">{t('recent.amount')}</TableHead>
                  <TableHead>{t('recent.source')}</TableHead>
                  <TableHead>{t('recent.status')}</TableHead>
                  <TableHead>{t('table.month')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recent.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="text-right">
                      {formatMoney(entry.amountCents, entry.currency, locale)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {t(`source.${entry.source}`)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {t(`status.${entry.status}`)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatMonth(entry.billingMonth, locale)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

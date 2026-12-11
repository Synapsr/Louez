'use client'

import { useTranslations } from 'next-intl'

import { SettingsSection } from '@/components/dashboard/settings-section'
import type { ConnectedAccountFinances } from '@/lib/stripe/connected-account-finances'

import { StripeConnectCard } from './stripe-connect-card'
import { StripeFinancesCard } from './stripe-finances-card'
import { PaymentFlowExplanation } from './payment-flow-explanation'

interface PaymentsContentProps {
  stripeAccountId: string | null
  stripeChargesEnabled: boolean
  stripeOnboardingComplete: boolean
  reservationMode: 'payment' | 'request'
  stripeConfigured: boolean
  defaultCurrency: string
  finances: ConnectedAccountFinances | null
}

export function PaymentsContent({
  stripeAccountId,
  stripeChargesEnabled,
  stripeOnboardingComplete,
  reservationMode,
  stripeConfigured,
  defaultCurrency,
  finances,
}: PaymentsContentProps) {
  const tErrors = useTranslations('errors')

  // Instance has no Stripe keys: online payments cannot be enabled from the
  // dashboard, so say it instead of offering a connect flow that would fail.
  if (!stripeConfigured) {
    return (
      <SettingsSection>
        <p className="text-muted-foreground text-body-m">{tErrors('stripeNotConfigured')}</p>
      </SettingsSection>
    )
  }

  return (
    <>
      <StripeConnectCard
        stripeAccountId={stripeAccountId}
        stripeChargesEnabled={stripeChargesEnabled}
        stripeOnboardingComplete={stripeOnboardingComplete}
      />

      {stripeChargesEnabled && stripeOnboardingComplete ? (
        <StripeFinancesCard defaultCurrency={defaultCurrency} finances={finances} />
      ) : null}

      {/* Setting Stripe up is the Stripe card's one button: the walkthrough
          below explains, without a second one. */}
      <PaymentFlowExplanation
        reservationMode={reservationMode}
        stripeChargesEnabled={stripeChargesEnabled}
        stripeAccountConnected={!!stripeAccountId}
      />
    </>
  )
}

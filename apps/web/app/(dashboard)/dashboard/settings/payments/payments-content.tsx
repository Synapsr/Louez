'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toastManager } from '@louez/ui'

import { SettingsSection } from '@/components/dashboard/settings-section'
import type { ConnectedAccountFinances } from '@/lib/stripe/connected-account-finances'

import { StripeConnectCard } from './stripe-connect-card'
import { StripeFinancesCard } from './stripe-finances-card'
import { PaymentFlowExplanation } from './payment-flow-explanation'
import { startStripeOnboarding } from './actions'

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
  const [isConnecting, setIsConnecting] = useState(false)
  const tErrors = useTranslations('errors')

  const handleConnectStripe = async () => {
    setIsConnecting(true)
    try {
      const result = await startStripeOnboarding()
      if (result.error) {
        toastManager.add({ title: tErrors(result.error.replace('errors.', '')), type: 'error' })
      } else if (result.url) {
        window.location.href = result.url
      }
    } catch {
      toastManager.add({ title: tErrors('generic'), type: 'error' })
    } finally {
      setIsConnecting(false)
    }
  }

  // Instance has no Stripe keys: online payments cannot be enabled from the
  // dashboard, so say it instead of offering a connect flow that would fail.
  if (!stripeConfigured) {
    return (
      <SettingsSection>
        <p className="text-muted-foreground text-sm">{tErrors('stripeNotConfigured')}</p>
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

      <PaymentFlowExplanation
        reservationMode={reservationMode}
        stripeChargesEnabled={stripeChargesEnabled}
        onConnectStripe={handleConnectStripe}
        isConnecting={isConnecting}
      />
    </>
  )
}

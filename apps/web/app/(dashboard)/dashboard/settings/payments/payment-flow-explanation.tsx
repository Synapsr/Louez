"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, AlertTitle, Badge, Button } from "@louez/ui";
import { FileCheckSolidIcon, ReviewSolidIcon, WarningIcon } from "@louez/ui/icons";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";

interface PaymentFlowExplanationProps {
  reservationMode: "payment" | "request";
  /** Something opens the store's online payments: Stripe, or another processor. */
  onlinePayments: boolean;
  /** Something could, where the store is, once connected. */
  onlinePaymentsOffered: boolean;
  /**
   * A Stripe account is linked. Unfinished, the Stripe card above already
   * warns, with « Terminer la configuration », and nothing shows here.
   */
  stripeAccountConnected: boolean;
}

/**
 * What the customers live through. Setting Stripe up is one button, in the
 * Stripe card above ("Connecter Stripe" or "Terminer la configuration"): this
 * card only explains, it never offers a second way to the same place.
 */
export const PaymentFlowExplanation = ({
  reservationMode,
  onlinePayments,
  onlinePaymentsOffered,
  stripeAccountConnected,
}: PaymentFlowExplanationProps) => {
  const t = useTranslations("dashboard.settings.payments.flowExplanation");

  // Determine the current scenario
  const isRequestMode = reservationMode === "request";

  // The booking mode is a fact about the store, not a state that ended.
  const requestBadge = (
    <Badge variant="secondary" className="gap-xs">
      <FileCheckSolidIcon className="h-3 w-3" />
      {t("modes.request")}
    </Badge>
  );

  // Scenario: customers can pay online. The cards above already say how they
  // book; only a request-mode store has something to do here: the
  // one-line case for instant payment, and the way there.
  if (onlinePayments) {
    if (!isRequestMode) return null;
    return (
      <SettingsSection>
        <SettingsRow
          label={t("suggestions.instantPayment.title")}
          description={t("suggestions.instantPayment.description")}
          control={
            <Button
              variant="outline"
              className="w-full"
              render={<Link href="/dashboard/settings/reservations" />}
            >
              {t("suggestions.instantPayment.action")}
            </Button>
          }
        />
      </SettingsSection>
    );
  }

  // Scenario: Request mode, chosen or the only one where nothing takes online payments.
  // The four steps, still, side by side when there is room: a reading, not an animation.
  if (isRequestMode || !onlinePaymentsOffered) {
    const steps = [
      t("steps.requestSubmitted"),
      t("steps.youReview"),
      t("steps.acceptOrReject"),
      t("steps.paymentOnSite"),
    ];
    return (
      <SettingsSection title={t("title")} description={t("subtitle")} action={requestBadge}>
        <div>
          <ol className="grid gap-x-xl gap-y-l @md/section:grid-cols-2 @2xl/section:grid-cols-4">
            {steps.map((step, index) => (
              <li key={step} className="border-border space-y-xs border-t-2 pt-m">
                <span className="text-muted-foreground block text-body-s font-heavy tabular-nums">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <p className="text-body-m">{step}</p>
              </li>
            ))}
          </ol>
        </div>

        {/* What a service would add, as a row: its button is on the cards above. */}
        {onlinePaymentsOffered && (
          <SettingsRow
            label={t("suggestions.enableStripe.title")}
            description={t("suggestions.enableStripe.description")}
          />
        )}
      </SettingsSection>
    );
  }

  // Scenario: Payment mode, Stripe started but unfinished: the Stripe card
  // holds the warning, what it costs and its button. Nothing to add here.
  if (stripeAccountConnected) return null;

  // Never connected: the Stripe card only invites, so the alert stays here,
  // without a button of its own (« Connecter Stripe » is just above).
  return (
    <SettingsSection
      title={t("title")}
      description={t("subtitle")}
      action={
        <Badge variant="failed" className="gap-xs">
          <ReviewSolidIcon className="h-3 w-3" />
          {t("modes.configRequired")}
        </Badge>
      }
    >
      {/* Wrapped: a row of the section gets the rows' padding, which would
          override the alert's own. */}
      <div>
        <Alert variant="error">
          <WarningIcon />
          <AlertTitle>{t("warnings.noStripeWithPayment.title")}</AlertTitle>
          <AlertDescription>{t("warnings.noStripeWithPayment.description")}</AlertDescription>
        </Alert>
      </div>
    </SettingsSection>
  );
};

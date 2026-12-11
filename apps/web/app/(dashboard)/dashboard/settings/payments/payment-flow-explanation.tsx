"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, AlertTitle, Badge, Button } from "@louez/ui";
import { StepList } from "@louez/ui/components/step-marker";
import {
  CheckCircleIcon,
  CreditCardIcon,
  CreditCardSolidIcon,
  FileCheckIcon,
  FileCheckSolidIcon,
  MailIcon,
  ReviewSolidIcon,
  WarningIcon,
  ZapSolidIcon,
} from "@louez/ui/icons";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";

import { FlowStep } from "./flow-step";
import { useStepAnimation } from "./use-step-animation";

interface PaymentFlowExplanationProps {
  reservationMode: "payment" | "request";
  stripeChargesEnabled: boolean;
  /**
   * A Stripe account is linked. Unfinished, the Stripe card above already
   * warns, with « Terminer la configuration ».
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
  stripeChargesEnabled,
  stripeAccountConnected,
}: PaymentFlowExplanationProps) => {
  const t = useTranslations("dashboard.settings.payments.flowExplanation");

  // Determine the current scenario
  const isRequestMode = reservationMode === "request";
  const hasStripe = stripeChargesEnabled;

  // Animation: cycle through steps every 2 seconds (only rendered pre-Stripe)
  const activeStep = useStepAnimation(4, 2000);

  // The booking mode is a fact about the store, not a state that ended.
  const requestBadge = (
    <Badge variant="secondary" className="gap-xs">
      <FileCheckSolidIcon className="h-3 w-3" />
      {t("modes.request")}
    </Badge>
  );

  // Scenario: Stripe connected. The full walkthrough has done its onboarding
  // job, so shrink to a summary and keep only the actionable nudge.
  if (hasStripe) {
    return (
      <SettingsSection
        title={t("title")}
        action={
          <>
            {isRequestMode ? (
              requestBadge
            ) : (
              <Badge variant="progress" className="gap-xs">
                <ZapSolidIcon className="h-3 w-3" />
                {t("modes.instant")}
              </Badge>
            )}
            <Badge variant="progress" className="gap-xs">
              <CreditCardSolidIcon className="h-3 w-3" />
              {t("modes.stripeActive")}
            </Badge>
          </>
        }
      >
        <p className="text-muted-foreground max-w-prose text-body-m">
          {isRequestMode ? t("info.requestWithStripe") : t("info.instantPayment")}
        </p>
        {isRequestMode && (
          <SettingsRow
            label={t("suggestions.instantPayment.title")}
            description={t("suggestions.instantPayment.description")}
          >
            <Button
              variant="outline"
              className="w-full sm:w-fit"
              render={<Link href="/dashboard/settings/reservations" />}
            >
              {t("suggestions.instantPayment.action")}
            </Button>
          </SettingsRow>
        )}
      </SettingsSection>
    );
  }

  // Scenario: Request mode without Stripe
  if (isRequestMode) {
    return (
      <SettingsSection title={t("title")} description={t("subtitle")} action={requestBadge}>
        <SettingsRow layout="stack" label={t("currentFlow")}>
          <StepList className="gap-zero">
            <FlowStep
              number={1}
              icon={FileCheckIcon}
              text={t("steps.requestSubmitted")}
              isActive={activeStep === 1}
            />
            <FlowStep
              number={2}
              icon={MailIcon}
              text={t("steps.youReview")}
              isActive={activeStep === 2}
            />
            <FlowStep
              number={3}
              icon={CheckCircleIcon}
              text={t("steps.acceptOrReject")}
              isActive={activeStep === 3}
            />
            <FlowStep
              number={4}
              icon={CreditCardIcon}
              text={t("steps.paymentOnSite")}
              isActive={activeStep === 4}
            />
          </StepList>
        </SettingsRow>

        {/* What Stripe would add, as a row: its button is the Stripe card's. */}
        <SettingsRow
          label={t("suggestions.enableStripe.title")}
          description={t("suggestions.enableStripe.description")}
        />
      </SettingsSection>
    );
  }

  // Scenario: Payment mode without Stripe. Started but unfinished, the Stripe
  // card already holds the alert and its button: the explanation stays text.
  if (stripeAccountConnected) {
    return (
      <SettingsSection title={t("title")} description={t("subtitle")}>
        <SettingsRow
          label={t("warnings.noStripeWithPayment.title")}
          description={t("warnings.noStripeWithPayment.description")}
        />
      </SettingsSection>
    );
  }

  // Never connected: the Stripe card only invites, so the alert stays here,
  // without a button of its own (« Connecter Stripe » is just above).
  return (
    <SettingsSection
      title={t("title")}
      description={t("subtitle")}
      className="border-destructive/50"
      action={
        <Badge variant="failed" className="gap-xs">
          <ReviewSolidIcon className="h-3 w-3" />
          {t("modes.configRequired")}
        </Badge>
      }
    >
      <Alert variant="error">
        <WarningIcon />
        <AlertTitle>{t("warnings.noStripeWithPayment.title")}</AlertTitle>
        <AlertDescription>{t("warnings.noStripeWithPayment.description")}</AlertDescription>
      </Alert>
    </SettingsSection>
  );
};

"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
} from "@louez/ui";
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
  onConnectStripe?: () => Promise<void>;
  isConnecting?: boolean;
}

export const PaymentFlowExplanation = ({
  reservationMode,
  stripeChargesEnabled,
  onConnectStripe,
  isConnecting = false,
}: PaymentFlowExplanationProps) => {
  const t = useTranslations("dashboard.settings.payments.flowExplanation");

  // Determine the current scenario
  const isRequestMode = reservationMode === "request";
  const hasStripe = stripeChargesEnabled;

  // Animation: cycle through steps every 2 seconds (only rendered pre-Stripe)
  const activeStep = useStepAnimation(4, 2000);

  const requestBadge = (
    <Badge variant="expired" className="gap-1">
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
              <Badge variant="progress" className="gap-1">
                <ZapSolidIcon className="h-3 w-3" />
                {t("modes.instant")}
              </Badge>
            )}
            <Badge variant="progress" className="gap-1">
              <CreditCardSolidIcon className="h-3 w-3" />
              {t("modes.stripeActive")}
            </Badge>
          </>
        }
      >
        <p className="text-muted-foreground max-w-prose text-sm">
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
          <ol>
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
          </ol>
        </SettingsRow>

        {/* What Stripe would add, as a row: its button under the text. */}
        <SettingsRow
          label={t("suggestions.enableStripe.title")}
          description={t("suggestions.enableStripe.description")}
        >
          {onConnectStripe && (
            <Button className="w-full sm:w-fit" onClick={onConnectStripe} isPending={isConnecting}>
              {t("suggestions.enableStripe.action")}
            </Button>
          )}
        </SettingsRow>
      </SettingsSection>
    );
  }

  // Scenario: Payment mode without Stripe (should not happen, but handle it)
  return (
    <SettingsSection
      title={t("title")}
      description={t("subtitle")}
      className="border-destructive/50"
      action={
        <Badge variant="failed" className="gap-1">
          <ReviewSolidIcon className="h-3 w-3" />
          {t("modes.configRequired")}
        </Badge>
      }
    >
      <Alert variant="error">
        <WarningIcon />
        <AlertTitle>{t("warnings.noStripeWithPayment.title")}</AlertTitle>
        <AlertDescription>{t("warnings.noStripeWithPayment.description")}</AlertDescription>
        {onConnectStripe && (
          <AlertAction>
            <Button onClick={onConnectStripe} isPending={isConnecting}>
              {t("suggestions.enableStripe.action")}
            </Button>
          </AlertAction>
        )}
      </Alert>
    </SettingsSection>
  );
};

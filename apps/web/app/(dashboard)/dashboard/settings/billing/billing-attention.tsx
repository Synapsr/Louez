"use client";

import Gleap from "gleap";
import { useTranslations } from "next-intl";

import { Alert, AlertAction, AlertDescription, AlertTitle, Button } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import type { BillingOverview } from "@/lib/billing/billing-overview";
import type { BillingBalance, BillingOverviewView } from "@/lib/billing-sync/pages";

import { useCardSetup } from "./use-card-setup";

/**
 * What the billing asks of the store now, at the top of the page and before anything
 * else: reservations paused (why, and the one action that lifts it), a balance near
 * its limit without a card, the service's notice, and a platform admin's read-only view.
 */
export const BillingAttention = ({
  policy,
  card,
  balance,
  canAddCard,
}: {
  policy: BillingOverview;
  card: BillingOverviewView["card"] | null;
  balance: BillingBalance | null;
  /** The owner can open Stripe Checkout for a card now. */
  canAddCard: boolean;
}) => {
  const t = useTranslations("dashboard.settings.billing");
  const setup = useCardSetup();

  const start = setup.start;
  const cardButton = canAddCard && (
    <Button size="sm" className="corner-full!" onClick={start} isPending={setup.opening}>
      {card === "saved" ? t("card.replace") : t("card.add")}
    </Button>
  );

  const reason = policy.blockedReason;
  const nearLimit = !reason && balance?.standing === "near" && card !== "saved";

  if (!reason && !nearLimit && !policy.notice && !policy.readOnly) return null;

  // Their own block on the page: the summary keeps its distance from them.
  return (
    <div className="space-y-m">
      {reason && (
        <Alert variant="error">
          <AlertTitle>{t("status.blocked")}</AlertTitle>
          <AlertDescription>{t(`blocked.${reason}`)}</AlertDescription>
          {/* Stripe's page could not open: said here, where the button was pressed. */}
          {setup.failed && reason !== "suspended" && (
            <FieldError role="alert">{t("card.startFailed")}</FieldError>
          )}
          <AlertAction>
            {reason === "suspended" ? (
              <Button size="sm" className="corner-full!" onClick={() => Gleap.open()}>
                {t("attention.contact")}
              </Button>
            ) : (
              cardButton
            )}
          </AlertAction>
        </Alert>
      )}
      {nearLimit && (
        <Alert variant="warning">
          <AlertTitle>{t("attention.nearLimitTitle")}</AlertTitle>
          <AlertDescription>{t("attention.nearLimit")}</AlertDescription>
          {setup.failed && <FieldError role="alert">{t("card.startFailed")}</FieldError>}
          {cardButton && <AlertAction>{cardButton}</AlertAction>}
        </Alert>
      )}
      {policy.notice && (
        <Alert variant="info">
          <AlertDescription>{policy.notice}</AlertDescription>
        </Alert>
      )}
      {policy.readOnly && (
        <Alert variant="neutral">
          <AlertDescription>{t("readOnly")}</AlertDescription>
        </Alert>
      )}
    </div>
  );
};

"use client";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { ShieldCheckIcon, WarningIcon } from "@louez/ui/icons";

import { SettingsSection } from "@/components/dashboard/settings-section";
import type {
  BillingBalance as BillingBalanceView,
  BillingOverviewView,
  BillingSavedCard,
} from "@/lib/billing-sync/pages";

import { BillingBalance } from "./billing-balance";
import { BillingCardStatus } from "./billing-card-status";
import { useCardSetup } from "./use-card-setup";

type BillingCardSectionProps = {
  card: BillingOverviewView["card"];
  savedCard: BillingSavedCard | null;
  /** The unpaid balance and its limit; null when the service does not invoice the store. */
  balance: BillingBalanceView | null;
  /** The overview's `add_card` notice: a card would pay the statements on their own. */
  asksForCard: boolean;
  /** Why no card can be added now; null when one can. */
  unavailable: BillingOverviewView["cardSetupUnavailable"];
  /** A platform admin sees the card and changes nothing. */
  readOnly: boolean;
};

/**
 * The billing card: the one on file, as Stripe last told the service, the unpaid
 * balance, and "Add a card" or "Replace card", which opens Stripe Checkout and comes
 * back here.
 */
export const BillingCardSection = ({
  card,
  savedCard,
  balance,
  asksForCard,
  unavailable,
  readOnly,
}: BillingCardSectionProps) => {
  const t = useTranslations("dashboard.settings.billing.card");
  const setup = useCardSetup();
  const canChange = !readOnly && unavailable === null;
  const needsAttention =
    card === "missing" || savedCard?.expired || (balance !== null && balance.standing !== "ok");
  return (
    <SettingsSection
      title={t("title")}
      description={t("description")}
      // The card's text says what is wrong; the icon makes it seen at a glance.
      action={needsAttention && <WarningIcon aria-hidden className="text-warning size-5" />}
    >
      <div className="space-y-xl">
      <BillingCardStatus card={card} savedCard={savedCard} />
      {balance && <BillingBalance balance={balance} />}
      {asksForCard && <p className="text-muted-foreground text-body-m">{t("addCardNotice")}</p>}

      {canChange && (
        <div className="space-y-m">
          <Button className="w-full sm:w-fit" onClick={setup.start} isPending={setup.opening}>
            {setup.opening ? t("opening") : savedCard ? t("replace") : t("add")}
          </Button>
          {setup.failed ? (
            <FieldError role="alert">
              {t("startFailed")}
            </FieldError>
          ) : (
            <p className="text-muted-foreground flex items-center gap-m text-body-m">
              <ShieldCheckIcon className="size-4 shrink-0" />
              {t("stripeNote")}
            </p>
          )}
        </div>
      )}
      {!readOnly && unavailable === "off" && (
        <p className="text-muted-foreground text-body-m">{t("off")}</p>
      )}
      </div>
    </SettingsSection>
  );
};

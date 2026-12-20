"use client";

import Link from "next/link";

import { useLocale, useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { Meter } from "@louez/ui/components/meter";
import { FieldError } from "@louez/ui/components/field";
import { ShieldCheckIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { SettingsSection } from "@/components/dashboard/settings-section";
import { cardBrandName, formatMinor } from "@/lib/billing/billing-format";
import type {
  BillingBalance,
  BillingOverviewView,
  BillingSavedCard,
} from "@/lib/billing-sync/pages";

import { BillingCardVisual } from "./billing-card-visual";
import { useCardSetup } from "./use-card-setup";

type BillingCardSectionProps = {
  card: BillingOverviewView["card"];
  savedCard: BillingSavedCard | null;
  /** The unpaid balance and its limit; null when the service does not invoice the store. */
  balance: BillingBalance | null;
  /** Why no card can be added now; null when one can. */
  unavailable: BillingOverviewView["cardSetupUnavailable"];
  /** A platform admin sees the card and changes nothing. */
  readOnly: boolean;
};

/**
 * The billing card: drawn as a card (billing-card-visual.tsx), what it is or why there
 * is none beside it, and the one thing to do on the right, "Add a card" or "Replace
 * card" (Stripe Checkout, back here), or the way to the subscription that still holds
 * it. Under it, the unpaid balance against its limit (README §8.8), as a gauge.
 */
export const BillingCardSection = ({
  card,
  savedCard,
  balance,
  unavailable,
  readOnly,
}: BillingCardSectionProps) => {
  const t = useTranslations("dashboard.settings.billing.card");
  const locale = useLocale();
  const setup = useCardSetup();
  // Nothing billed, nothing to add a card for.
  const canChange = !readOnly && unavailable === null && card !== "not_needed";

  const brand = savedCard ? cardBrandName(savedCard.brand) : null;
  const expiry =
    savedCard && savedCard.expMonth !== null && savedCard.expYear !== null
      ? `${String(savedCard.expMonth).padStart(2, "0")}/${savedCard.expYear}`
      : null;

  const row: { label: string; description?: string; warning?: boolean } =
    card === "saved" && savedCard
      ? {
          label: savedCard.last4
            ? t("saved", { brand: brand ?? t("otherBrand"), last4: savedCard.last4 })
            : t("onFile"),
          description: expiry
            ? savedCard.expired
              ? t("expired", { date: expiry })
              : t("expires", { date: expiry })
            : undefined,
          warning: savedCard.expired,
        }
      : {
          saved: { label: t("onFile") },
          missing: { label: t("noneLabel"), description: t("emptyTitle") },
          unknown: { label: t("unknownLabel"), description: t("unknown") },
          not_needed: { label: t("notNeededLabel"), description: t("notNeeded") },
          in_louez: { label: t("inLouezLabel"), description: t("inLouez") },
        }[card];

  const start = setup.start;

  const action =
    card === "in_louez" ? (
      <Button variant="outline" render={<Link href="/dashboard/settings/subscription" />}>
        {t("seeSubscription")}
      </Button>
    ) : canChange ? (
      <Button
        variant={card === "saved" && !savedCard?.expired ? "outline" : "default"}
        onClick={start}
        isPending={setup.opening}
      >
        {setup.opening ? t("opening") : savedCard ? t("replace") : t("add")}
      </Button>
    ) : null;

  const showsBalance = balance !== null && (balance.amountMinor > 0 || balance.limitMinor !== null);
  const money = (minor: number) => formatMinor(minor, balance?.currency ?? "eur", locale);

  return (
    <SettingsSection title={t("title")} description={t("description")}>
      <div className="flex flex-wrap items-center gap-x-xl gap-y-l">
        <BillingCardVisual
          kind={card === "saved" ? "saved" : card === "missing" ? "missing" : "elsewhere"}
          last4={savedCard?.last4}
          expired={savedCard?.expired}
          onAdd={canChange ? start : undefined}
          addLabel={t("add")}
        />
        <div className="min-w-[12rem] flex-1 space-y-xxs">
          <p className="text-body-m font-medium">{row.label}</p>
          {row.description && (
            <p
              className={cn(
                "text-body-m",
                row.warning ? "text-warning-ink" : "text-muted-foreground",
              )}
            >
              {row.description}
            </p>
          )}
        </div>
        {action}
      </div>

      {showsBalance &&
        balance && (
          // What is owed against the limit: a gauge that fills, coloured as it nears it.
          <div className="space-y-s">
            <div className="flex flex-wrap items-baseline justify-between gap-x-l text-body-m">
              <span className="font-medium">{t("balanceLabel")}</span>
              <span className="tabular-nums">
                <span className="font-medium">{money(balance.amountMinor)}</span>
                {balance.limitMinor !== null && (
                  <span className="text-muted-foreground">
                    {" "}
                    {t("balanceOf", { limit: money(balance.limitMinor) })}
                  </span>
                )}
              </span>
            </div>
            {balance.limitMinor !== null && (
              <Meter
                aria-label={t("balanceLabel")}
                value={Math.min(balance.amountMinor, balance.limitMinor)}
                max={balance.limitMinor}
                tone={
                  balance.standing === "reached"
                    ? "error"
                    : balance.standing === "near"
                      ? "warning"
                      : "default"
                }
              />
            )}
            {balance.limitMinor !== null && balance.standing !== "ok" && (
              <p
                className={cn(
                  "text-body-s",
                  balance.standing === "reached" ? "text-destructive-ink" : "text-warning-ink",
                )}
              >
                {balance.standing === "reached" ? t("balanceReached") : t("balanceNear")}
              </p>
            )}
          </div>
        )}

      {canChange &&
        (setup.failed ? (
          <FieldError role="alert">{t("startFailed")}</FieldError>
        ) : (
          <p className="text-muted-foreground flex items-center gap-m text-body-s">
            <ShieldCheckIcon aria-hidden className="size-4 shrink-0" />
            {t("stripeNote")}
          </p>
        ))}
      {!readOnly && unavailable === "off" && (
        <p className="text-muted-foreground text-body-m">{t("off")}</p>
      )}
    </SettingsSection>
  );
};

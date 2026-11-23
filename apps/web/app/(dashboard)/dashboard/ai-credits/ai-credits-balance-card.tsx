"use client";

import { useEffect, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Clock, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge, Button, Card, CardPanel } from "@louez/ui";
import { cn } from "@louez/utils";

import { AiMascot, type AiMascotState } from "@/components/dashboard/ai-mascot/ai-mascot";
import {
  aiCreditsLevel,
  creditsEquivalent,
  formatCredits,
  type AiCreditsLevel,
} from "@/components/dashboard/ai-credits/util.ai-credits";
import { aiCreditsRunway } from "@/components/dashboard/ai-credits/util.ai-credits-recap";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import { AUTO_TOPUP_SECTION_ID } from "./ai-credits-auto-topup";
import { RechargeButton } from "./recharge-button";

/** How long the mascot celebrates a recharge before showing the balance again. */
const CELEBRATION_MS = 2400;

const MASCOT_STATE: Record<AiCreditsLevel, AiMascotState> = {
  unlimited: "idle",
  ok: "idle",
  low: "tired",
  empty: "empty",
};

/**
 * Turns the automatic-recharge switch on (nothing is saved: the card then
 * shows its settings and its "Save"), focuses it and brings the card into view.
 */
const focusAutoTopup = () => {
  const toggle = document.querySelector<HTMLElement>(`#${AUTO_TOPUP_SECTION_ID} [role="switch"]`);
  if (toggle?.getAttribute("aria-checked") === "false") toggle.click();
  toggle?.focus({ preventScroll: true });
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // After the card has grown with its settings.
  requestAnimationFrame(() =>
    document
      .getElementById(AUTO_TOPUP_SECTION_ID)
      ?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" }),
  );
};

interface AiCreditsBalanceCardProps {
  /** The balance as the page was rendered; the live read replaces it. */
  balance: {
    totalCredits: number | null;
    monthlyIncludedCredits: number | null;
    monthlyRemainingCredits: number | null;
    prepaidCredits: number;
  };
  /** A pack was bought once: the wallet is no longer a newcomer's. */
  hasPurchased: boolean;
  /** Never bought nor spent a credit (as rendered): a zero is not a warning. */
  isNewcomer: boolean;
  /** Back from a successful Stripe payment (`?topup=success`). */
  justRecharged: boolean;
  canTopup: boolean;
  autoTopupEnabled: boolean;
  /** Credits spent since the 1st: the pace the runway is projected from. */
  spentThisMonth: number;
}

/**
 * The wallet, first on the page: the balance in large, its state (Low, Used
 * up), the monthly and prepaid pockets on one secondary line, then what helps
 * decide: how long the balance lasts at this month's pace, "Recharge", and
 * automatic recharge while it is off.
 *
 * It follows the live balance the sidebar already reads, so a recharge in
 * another tab or a conversation billed meanwhile shows without a reload.
 */
export const AiCreditsBalanceCard = ({
  balance,
  hasPurchased,
  isNewcomer,
  justRecharged,
  canTopup,
  autoTopupEnabled,
  spentThisMonth,
}: AiCreditsBalanceCardProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const locale = useLocale();
  const { data } = useQuery(aiCreditsQueries.balance());
  const live = data?.enabled ? data : null;

  const { totalCredits, monthlyIncludedCredits, monthlyRemainingCredits, prepaidCredits } =
    live ?? balance;
  const newcomer = live ? !hasPurchased && !live.hasUsedCredits : isNewcomer;
  const level = aiCreditsLevel(totalCredits);
  // A newcomer's wallet is never presented as a problem.
  const shownLevel: AiCreditsLevel = newcomer && level !== "unlimited" ? "ok" : level;

  // The mascot celebrates a successful recharge once, then shows the balance.
  const [celebrating, setCelebrating] = useState(justRecharged);
  useEffect(() => {
    if (!celebrating) return;
    const timer = window.setTimeout(() => setCelebrating(false), CELEBRATION_MS);
    return () => window.clearTimeout(timer);
  }, [celebrating]);

  const credits = (value: number) => formatCredits(value, locale);

  const pockets = [
    {
      key: "monthly",
      title: t("page.monthlyTitle"),
      value: monthlyRemainingCredits === null ? t("unlimited") : credits(monthlyRemainingCredits),
      hint:
        monthlyIncludedCredits === null
          ? t("page.monthlyUnlimitedHint")
          : monthlyIncludedCredits === 0
            ? t("page.monthlyNoneHint")
            : t("page.monthlyUsedHint", {
                used: credits(Math.max(0, monthlyIncludedCredits - (monthlyRemainingCredits ?? 0))),
                included: credits(monthlyIncludedCredits),
              }),
    },
    {
      key: "prepaid",
      title: t("page.prepaidTitle"),
      value: credits(prepaidCredits),
      hint: t("page.prepaidHint"),
    },
  ];

  const runway = newcomer
    ? null
    : aiCreditsRunway({ balance: totalCredits, spentThisMonth, now: new Date() });
  const runwayText =
    runway === null
      ? null
      : runway.unit === "days"
        ? t("page.recapRunwayDays", { count: runway.count })
        : runway.unit === "months"
          ? t("page.recapRunwayMonths", { count: runway.count })
          : runway.unit === "lessThanDay"
            ? t("page.recapRunwayLessThanDay")
            : t("page.recapRunwayOverYear");

  const alert =
    shownLevel === "empty" ? t("emptyBalanceHint") : shownLevel === "low" ? t("lowBalanceHint") : null;
  const offerAutoTopup = canTopup && !autoTopupEnabled && level !== "unlimited";
  const hasDecision = Boolean(alert || runwayText || canTopup);

  return (
    <Card className="@container/balance min-w-0">
      <CardPanel className="flex flex-col gap-5 p-4 sm:p-6">
        <div className="flex items-center gap-4 @md/balance:gap-5">
          <AiMascot
            state={celebrating ? "happy" : MASCOT_STATE[shownLevel]}
            role="none"
            size={72}
            className="shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <p className="text-muted-foreground text-sm font-medium">{t("page.totalTitle")}</p>
              {shownLevel === "low" && <Badge variant="warning">{t("lowBalance")}</Badge>}
              {shownLevel === "empty" && <Badge variant="failed">{t("emptyBalance")}</Badge>}
            </div>
            <p className="text-muted-foreground mt-1 text-lg font-medium">
              {totalCredits === null ? (
                <span className="text-foreground text-4xl leading-none font-bold tracking-tight @md/balance:text-5xl">
                  {t("unlimited")}
                </span>
              ) : (
                t.rich("page.balanceValue", {
                  count: Math.round(totalCredits * 10) / 10,
                  value: (chunks) => (
                    <span className="text-foreground text-5xl leading-none font-bold tracking-tight">
                      {chunks}
                    </span>
                  ),
                })
              )}
            </p>
            <p className="text-muted-foreground mt-1.5 text-sm">
              {totalCredits === null
                ? t("page.totalUnlimitedHint")
                : t("conversationsHint", { count: creditsEquivalent(totalCredits, 1) ?? 0 })}
            </p>
          </div>
        </div>

        <dl className="text-muted-foreground grid gap-x-6 gap-y-1.5 text-xs @lg/balance:grid-cols-2">
          {pockets.map(({ key, title, value, hint }) => (
            <div key={key} className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
              <dt>{title}</dt>
              <dd className="min-w-0">
                <span className="text-foreground font-semibold">{value}</span>
                <span aria-hidden> · </span>
                {hint}
              </dd>
            </div>
          ))}
        </dl>

        {hasDecision && (
          // Tinted only when it says something; buttons alone sit on the card.
          <div
            className={cn(
              "flex flex-col gap-3",
              (alert || runwayText) && "bg-muted/40 rounded-xl p-3.5 sm:p-4",
            )}
          >
            {(alert || runwayText) && (
              <div className="min-w-0 flex-1 space-y-1.5" role={alert ? "status" : undefined}>
                {alert && (
                  <p className="flex items-start gap-2 text-sm leading-relaxed">
                    <AlertTriangle
                      aria-hidden
                      className={cn(
                        "mt-0.5 size-4 shrink-0",
                        shownLevel === "empty"
                          ? "text-badge-failed-foreground"
                          : "text-badge-warning-foreground",
                      )}
                    />
                    {alert}
                  </p>
                )}
                {runwayText && (
                  <p className="text-muted-foreground flex items-start gap-2 text-sm leading-relaxed">
                    <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {runwayText}
                  </p>
                )}
              </div>
            )}
            {canTopup && (
              <div className="flex flex-col gap-2 @sm/balance:flex-row @sm/balance:flex-wrap">
                <RechargeButton label={t("recharge")} className="max-sm:h-11" />
                {offerAutoTopup && (
                  <Button
                    type="button"
                    variant="outline"
                    className="max-sm:h-11"
                    onClick={focusAutoTopup}
                  >
                    <RefreshCw aria-hidden />
                    {t("page.recapSuggestAutoTopup")}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </CardPanel>
    </Card>
  );
};

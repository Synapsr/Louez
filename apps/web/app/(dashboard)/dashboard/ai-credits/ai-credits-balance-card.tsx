"use client";

import { useEffect, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { Clock, Infinity as InfinityIcon, RefreshCw } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Button, Card, CardPanel } from "@louez/ui";
import { cn } from "@louez/utils";

import { AiMascot, type AiMascotState } from "@/components/dashboard/ai-mascot/ai-mascot";
import {
  aiCreditsLevel,
  creditsEquivalent,
  formatCredits,
  type AiCreditsLevel,
} from "@/components/dashboard/ai-credits/util.ai-credits";
import {
  aiCreditsRunway,
  splitAroundFirst,
} from "@/components/dashboard/ai-credits/util.ai-credits-recap";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import { AUTO_TOPUP_SECTION_ID } from "./ai-credits-auto-topup";
import { RechargeButton } from "./recharge-button";

/** How long the mascot celebrates a recharge before showing the balance again. */
const CELEBRATION_MS = 2400;

/** The hero's buttons: 44px on a phone, a white focus halo on the blue. */
const HERO_BUTTON =
  "max-sm:h-11 focus-visible:ring-white/70 in-[.theme-lagon]:focus-visible:ring-white/70";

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
 * The wallet, first on the page and the hero of it: the balance in large on
 * the primary colour, with what it means right under it (about how many
 * conversations, how long at this month's pace). The monthly and prepaid
 * pockets show as two frosted tiles only when the plan includes monthly
 * credits; otherwise the balance is all prepaid and the card says it never
 * expires. "Recharge" and automatic recharge sit beside the balance. When it
 * runs low, a footer band carries the state and its warning as one message.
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
  const format = useFormatter();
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

  // With no monthly credits in the plan, the balance is the prepaid pocket
  // alone: two tiles would repeat it next to a "0".
  const showsPockets = monthlyIncludedCredits !== 0;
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
    shownLevel === "empty"
      ? t("emptyBalanceHint")
      : shownLevel === "low"
        ? t("lowBalanceHint")
        : null;
  const offerAutoTopup = canTopup && !autoTopupEnabled && level !== "unlimited";
  // The runway's duration in bold, the sentence itself untouched.
  const runwayParts =
    runwayText && runway && "count" in runway
      ? splitAroundFirst(runwayText, format.number(runway.count))
      : null;

  // A row on a small card, a column beside the balance on a wide one.
  const buttons = canTopup && (
    <div className="flex flex-col gap-2 @sm/balance:flex-row @sm/balance:flex-wrap @2xl/balance:w-72 @2xl/balance:flex-col @2xl/balance:flex-nowrap">
      <RechargeButton
        label={t("recharge")}
        variant="ghost"
        className={cn(
          HERO_BUTTON,
          "text-lagon-700 bg-white hover:bg-white/90 hover:text-lagon-700 in-[.theme-lagon]:hover:bg-white/90 in-[.theme-lagon]:active:bg-lagon-50 shadow-[0_1px_2px_--theme(--color-black/18%)]",
        )}
      />
      {offerAutoTopup && (
        <Button
          type="button"
          variant="ghost"
          className={cn(
            HERO_BUTTON,
            "bg-white/12 text-white ring-1 ring-white/35 ring-inset hover:bg-white/20 hover:text-white in-[.theme-lagon]:hover:bg-white/20 in-[.theme-lagon]:active:bg-white/25",
          )}
          onClick={focusAutoTopup}
        >
          <RefreshCw aria-hidden />
          {t("page.recapSuggestAutoTopup")}
        </Button>
      )}
    </div>
  );

  return (
    // The hero of the page, a wallet: the primary colour, white type, the
    // balance as the one big number.
    <Card className="@container/balance from-lagon-600 to-lagon-800 dark:from-lagon-700 dark:to-lagon-900 min-w-0 overflow-hidden bg-linear-135 text-white shadow-[0_14px_32px_-18px_color-mix(in_oklch,var(--primary)_80%,transparent)]">
      {/* A soft light in the corner, so the surface is not flat. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -top-28 -right-20 size-72 rounded-full bg-white/10 blur-3xl"
      />
      <CardPanel className="relative flex flex-col gap-5 p-4 sm:p-6 @2xl/balance:flex-row @2xl/balance:items-center @2xl/balance:justify-between">
        <div className="flex min-w-0 items-center gap-4 @md/balance:gap-5">
          <span className="flex size-20 shrink-0 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25 ring-inset @md/balance:size-24">
            <AiMascot
              state={celebrating ? "happy" : MASCOT_STATE[shownLevel]}
              role="none"
              size={60}
              className="@md/balance:scale-110"
            />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-white/90">{t("page.totalTitle")}</p>
            <p className="mt-1.5 text-xl font-medium text-white/90">
              {totalCredits === null ? (
                <span className="text-4xl leading-none font-bold tracking-tight text-white @md/balance:text-5xl">
                  {t("unlimited")}
                </span>
              ) : (
                t.rich("page.balanceValue", {
                  count: Math.round(totalCredits * 10) / 10,
                  value: (chunks) => (
                    <span className="text-6xl leading-none font-bold tracking-tight text-white @md/balance:text-7xl">
                      {chunks}
                    </span>
                  ),
                })
              )}
            </p>
            <p className="mt-2 text-sm text-white/90">
              {totalCredits === null
                ? t("page.totalUnlimitedHint")
                : t("conversationsHint", { count: creditsEquivalent(totalCredits, 1) ?? 0 })}
            </p>
            {(runwayText || !showsPockets) && (
              <ul className="mt-3 space-y-1.5 text-sm leading-snug text-white/90">
                {runwayText && (
                  <li className="flex items-start gap-2">
                    <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />
                    <span>
                      {runwayParts ? (
                        <>
                          {runwayParts.before}
                          <strong className="font-bold whitespace-nowrap text-white">
                            {runwayParts.match}
                          </strong>
                          {runwayParts.after}
                        </>
                      ) : (
                        runwayText
                      )}
                    </span>
                  </li>
                )}
                {!showsPockets && (
                  <li className="flex items-start gap-2">
                    <InfinityIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {t("topup.noExpiry")}
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>

        {/* Wide: the buttons beside the balance. Narrower, they follow the
            warning, in the footer. */}
        {buttons && <div className="hidden shrink-0 @2xl/balance:block">{buttons}</div>}
      </CardPanel>

      {/* The two pockets the balance is made of, when the plan includes
          monthly credits, as small frosted tiles. */}
      {showsPockets && (
        <dl className="relative grid grid-cols-2 gap-2.5 px-4 pb-4 sm:px-6 sm:pb-6 @2xl/balance:max-w-2xl">
          {pockets.map(({ key, title, value, hint }) => (
            <div
              key={key}
              className="flex min-w-0 flex-col rounded-xl bg-white/10 p-3 ring-1 ring-white/15 ring-inset"
            >
              <dt className="text-xs font-medium">{title}</dt>
              <dd className="mt-1 min-w-0">
                <span className="block text-2xl leading-tight font-bold tabular-nums">{value}</span>
                <span className="mt-0.5 block text-xs leading-snug">{hint}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}

      {alert ? (
        // When it runs low, the card's own footer band: the state and its
        // warning (then the buttons, on a narrow card).
        <div className="relative flex flex-col gap-3.5 bg-black/18 px-4 py-4 sm:px-6">
          {/* The state and what it means, read as one message. */}
          <p role="status" className="text-sm leading-relaxed">
            <span
              className={cn(
                "me-2 inline-block rounded-full px-2 py-0.5 align-[1px] text-xs leading-normal font-semibold",
                shownLevel === "empty" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900",
              )}
            >
              {shownLevel === "empty" ? t("emptyBalance") : t("lowBalance")}
            </span>
            {alert}
          </p>
          {buttons && <div className="@2xl/balance:hidden">{buttons}</div>}
        </div>
      ) : (
        buttons && (
          <div className="relative px-4 pb-4 sm:px-6 sm:pb-6 @2xl/balance:hidden">{buttons}</div>
        )
      )}
    </Card>
  );
};

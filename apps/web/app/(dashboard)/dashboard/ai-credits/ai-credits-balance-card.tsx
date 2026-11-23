"use client";

import { useEffect, useState, type ReactNode } from "react";

import Link from "next/link";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Clock, Infinity as InfinityIcon, RefreshCw } from "lucide-react";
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
  monthlyUsedShare,
  type AiCreditsOffer,
} from "@/components/dashboard/ai-credits/util.ai-credits-offer";
import {
  aiCreditsRunway,
  splitAroundFirst,
} from "@/components/dashboard/ai-credits/util.ai-credits-recap";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";

import { AUTO_TOPUP_SECTION_ID } from "./ai-credits-auto-topup";
import { RechargeButton } from "./recharge-button";

/** How long the mascot celebrates a recharge before showing the balance again. */
const CELEBRATION_MS = 2400;

const SUBSCRIPTION_PAGE = "/dashboard/settings/subscription";

/** The hero's buttons: 44px on a phone, a white focus halo on the blue. */
const HERO_BUTTON =
  "max-sm:h-11 focus-visible:ring-white/70 in-[.theme-lagon]:focus-visible:ring-white/70";
const WHITE_BUTTON =
  "text-lagon-700 bg-white hover:bg-white/90 hover:text-lagon-700 in-[.theme-lagon]:hover:bg-white/90 in-[.theme-lagon]:active:bg-lagon-50 shadow-[0_1px_2px_--theme(--color-black/18%)]";
const GHOST_BUTTON =
  "bg-white/12 text-white ring-1 ring-white/35 ring-inset hover:bg-white/20 hover:text-white in-[.theme-lagon]:hover:bg-white/20 in-[.theme-lagon]:active:bg-white/25";

/** The frosted panel beside the main figure: the prepaid reserve, or the plan pitch. */
const SIDE_PANEL =
  "flex min-w-0 shrink-0 flex-col gap-3 rounded-2xl bg-white/10 p-4 ring-1 ring-white/20 ring-inset @2xl/balance:w-72";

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
  /** A plan that includes more monthly credits than the store's (`nextAiCreditsOffer`). */
  upgrade: AiCreditsOffer | null;
}

/**
 * The wallet, first on the page and the hero of it, shaped by the store's
 * plan:
 *
 * - A plan that includes credits every month (Pro, Ultra) leads with what the
 *   merchant used: "12 used of 50" on a gauge, renewed on the 1st, like a
 *   usage tab. The prepaid credits that take over once it is full sit beside
 *   it as a reserve, with "Recharge" and automatic recharge, since that is
 *   what a recharge fills. A higher plan, when one includes more, gets a line.
 * - Pay as you go only has the prepaid credits: the balance is the figure,
 *   with its buttons right under it, and the panel beside it pitches the
 *   plan that includes credits.
 *
 * Under both, how long the balance lasts at this month's pace and, when it
 * runs low, a footer band with the state and its warning as one message. It
 * follows the live balance the sidebar already reads, so a recharge in another
 * tab or a conversation billed meanwhile shows without a reload.
 */
export const AiCreditsBalanceCard = ({
  balance,
  hasPurchased,
  isNewcomer,
  justRecharged,
  canTopup,
  autoTopupEnabled,
  spentThisMonth,
  upgrade,
}: AiCreditsBalanceCardProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tUpsell = useTranslations("dashboard.aiCredits.upsell");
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

  // A plan with a monthly allowance shows its consumption first.
  const included =
    monthlyIncludedCredits !== null && monthlyIncludedCredits > 0 ? monthlyIncludedCredits : null;
  const monthlyRemaining = monthlyRemainingCredits ?? 0;
  const monthlyUsed = included === null ? 0 : Math.max(0, included - monthlyRemaining);
  const usedShare = included === null ? 0 : monthlyUsedShare(included, monthlyRemaining);
  const monthlyFull = included !== null && usedShare >= 1;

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
  // The runway's duration in bold, the sentence itself untouched.
  const runwayParts =
    runwayText && runway && "count" in runway
      ? splitAroundFirst(runwayText, format.number(runway.count))
      : null;

  const alert =
    shownLevel === "empty"
      ? t("emptyBalanceHint")
      : shownLevel === "low"
        ? t("lowBalanceHint")
        : null;
  const offerAutoTopup = canTopup && !autoTopupEnabled && level !== "unlimited";

  /** "Recharge" and automatic recharge: a row under the balance, a column in the reserve. */
  const actions = (layout: "row" | "column") =>
    canTopup && (
      <div
        className={cn(
          "flex flex-col gap-2",
          layout === "row" && "@sm/balance:flex-row @sm/balance:flex-wrap",
        )}
      >
        <RechargeButton
          label={t("recharge")}
          variant="ghost"
          className={cn(HERO_BUTTON, WHITE_BUTTON)}
        />
        {offerAutoTopup && (
          <Button
            type="button"
            variant="ghost"
            className={cn(HERO_BUTTON, GHOST_BUTTON)}
            onClick={focusAutoTopup}
          >
            <RefreshCw aria-hidden />
            {t("page.recapSuggestAutoTopup")}
          </Button>
        )}
      </div>
    );

  const facts: ReactNode[] = [];
  if (runwayText) {
    facts.push(
      <li key="runway" className="flex items-start gap-2">
        <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          {runwayParts ? (
            <>
              {runwayParts.before}
              <strong className="font-bold whitespace-nowrap text-white">{runwayParts.match}</strong>
              {runwayParts.after}
            </>
          ) : (
            runwayText
          )}
        </span>
      </li>,
    );
  }
  // Pay as you go: the whole balance is prepaid, so it never expires.
  if (included === null && monthlyIncludedCredits === 0) {
    facts.push(
      <li key="expiry" className="flex items-start gap-2">
        <InfinityIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        {t("topup.noExpiry")}
      </li>,
    );
  }
  const factList =
    facts.length > 0 ? (
      <ul className="mt-3 space-y-1.5 text-sm leading-snug text-white/90">{facts}</ul>
    ) : null;

  const mascot = (
    <span className="flex size-20 shrink-0 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25 ring-inset @md/balance:size-24">
      <AiMascot
        state={celebrating ? "happy" : MASCOT_STATE[shownLevel]}
        role="none"
        size={60}
        className="@md/balance:scale-110"
      />
    </span>
  );

  const upgradeLabel = upgrade ? tUpsell("upgrade", { plan: upgrade.name }) : null;
  const upgradeBenefit = upgrade
    ? tUpsell("benefit", { plan: upgrade.name, count: upgrade.monthlyCredits })
    : null;

  return (
    // The hero of the page, a wallet: the primary colour, white type.
    <Card className="@container/balance from-lagon-600 to-lagon-800 dark:from-lagon-700 dark:to-lagon-900 min-w-0 overflow-hidden bg-linear-135 text-white shadow-[0_14px_32px_-18px_color-mix(in_oklch,var(--primary)_80%,transparent)]">
      {/* A soft light in the corner, so the surface is not flat. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -top-28 -right-20 size-72 rounded-full bg-white/10 blur-3xl"
      />
      <CardPanel className="relative flex flex-col gap-5 p-4 sm:p-6 @2xl/balance:flex-row @2xl/balance:items-stretch @2xl/balance:gap-6">
        {included !== null ? (
          <>
            {/* What the plan's credits did this month, as a usage gauge. */}
            <div className="flex min-w-0 flex-1 items-center gap-4 @md/balance:gap-5">
              {mascot}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white/90">{t("page.monthlyTitle")}</p>
                <p className="mt-1.5 text-xl font-medium text-white/90">
                  {t.rich("page.monthlyUsedValue", {
                    used: credits(monthlyUsed),
                    included: credits(included),
                    value: (chunks) => (
                      <span className="text-6xl leading-none font-bold tracking-tight text-white tabular-nums @md/balance:text-7xl">
                        {chunks}
                      </span>
                    ),
                  })}
                </p>
                <div
                  role="meter"
                  aria-label={t("page.monthlyTitle")}
                  aria-valuemin={0}
                  aria-valuemax={included}
                  aria-valuenow={Math.min(monthlyUsed, included)}
                  aria-valuetext={t("page.monthlyUsedHint", {
                    used: credits(monthlyUsed),
                    included: credits(included),
                  })}
                  className="mt-4 h-2.5 max-w-md overflow-hidden rounded-full bg-white/20"
                >
                  <span
                    className={cn(
                      "block h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none",
                      monthlyFull ? "bg-amber-200" : "bg-white",
                    )}
                    style={{ width: `${usedShare * 100}%` }}
                  />
                </div>
                <div className="mt-2 flex max-w-md flex-wrap justify-between gap-x-3 gap-y-1 text-sm text-white/90">
                  <span>{t("page.monthlyRenewal")}</span>
                  <span className="ms-auto font-medium tabular-nums">
                    {format.number(usedShare, { style: "percent" })}
                  </span>
                </div>
                {factList}
              </div>
            </div>

            {/* The prepaid reserve: what takes over once the month's credits
                are used, and what a recharge fills. Lit up while it does. */}
            <div className={cn(SIDE_PANEL, monthlyFull && "ring-2 ring-amber-200")}>
              <div>
                <p className="text-sm font-medium">{t("page.prepaidTitle")}</p>
                <p className="mt-1 text-3xl leading-tight font-bold tabular-nums">
                  {credits(prepaidCredits)}
                </p>
                <p className="text-sm text-white/90">{t("page.prepaidHint")}</p>
              </div>
              {actions("column")}
            </div>
          </>
        ) : (
          <>
            {/* Pay as you go: the prepaid balance is the figure, its buttons under it. */}
            <div className="flex min-w-0 flex-1 items-center gap-4 @md/balance:gap-5">
              {mascot}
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
                {factList}
                {canTopup && <div className="mt-4">{actions("row")}</div>}
              </div>
            </div>

            {/* Where a plan would show its monthly credits, the plan that has them. */}
            {upgrade && (
              <div className={SIDE_PANEL}>
                <div className="space-y-1">
                  <p className="text-sm font-semibold">{tUpsell("didYouKnow")}</p>
                  <p className="text-sm leading-relaxed text-white/90">{upgradeBenefit}</p>
                </div>
                <Button
                  variant="ghost"
                  className={cn(HERO_BUTTON, WHITE_BUTTON, "mt-auto")}
                  render={<Link href={SUBSCRIPTION_PAGE} />}
                >
                  {upgradeLabel}
                  <ArrowRight aria-hidden />
                </Button>
              </div>
            )}
          </>
        )}
      </CardPanel>

      {/* A plan below the top one: the next one, in one line. */}
      {included !== null && upgrade && (
        <p className="relative px-4 pb-4 text-sm leading-relaxed text-white/90 sm:px-6 sm:pb-5">
          {upgradeBenefit}{" "}
          <Link
            href={SUBSCRIPTION_PAGE}
            // A 44px tap target on a phone without spreading the lines.
            className="-my-3 inline-flex items-center gap-1 rounded-sm py-3 font-semibold whitespace-nowrap text-white underline underline-offset-2 outline-none focus-visible:ring-[3px] focus-visible:ring-white/70 sm:my-0 sm:py-0"
          >
            {upgradeLabel}
            <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </p>
      )}

      {alert && (
        // When it runs low, the card's own footer band: the state and its
        // warning, read as one message.
        <div className="relative bg-black/18 px-4 py-4 sm:px-6">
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
        </div>
      )}
    </Card>
  );
};

"use client";

import { useEffect, useState } from "react";

import { useFormatter, useTranslations } from "next-intl";

import { Badge, PopoverDescription } from "@louez/ui";
import { cn } from "@louez/utils";

import { AI_WASH } from "@/components/dashboard/ai-credits/ai-tone";
import {
  aiCreditsLevel,
  creditsEquivalent,
  type AiCreditsLevel,
} from "@/components/dashboard/ai-credits/util.ai-credits";
import {
  aiCreditsRunway,
  splitAroundFirst,
} from "@/components/dashboard/ai-credits/util.ai-credits-recap";
import { HelpPopover } from "@/components/dashboard/help-popover";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";

import { RechargeButton } from "./recharge-button";
import {
  useLiveAiCreditsBalance,
  type AiCreditsBalanceSnapshot,
} from "./use-live-ai-credits-balance";

/** How long the figure stays lit after a recharge. */
const RECHARGED_MS = 2400;

const TITLE_ID = "ai-credits-prepaid-title";

interface AiCreditsPrepaidCardProps {
  /** The balance as the page was rendered; the live read replaces it. */
  balance: AiCreditsBalanceSnapshot;
  /** A pack was bought once: the wallet is no longer a newcomer's. */
  hasPurchased: boolean;
  /** Never bought nor spent a credit (as rendered): a zero is not a warning. */
  isNewcomer: boolean;
  /** Back from a successful Stripe payment (`?topup=success`). */
  justRecharged: boolean;
  canTopup: boolean;
  /** Credits spent since the 1st: the pace the runway is projected from. */
  spentThisMonth: number;
}

/**
 * The prepaid half of the balance: what a recharge fills and what never
 * expires. The figure with its state ("Low", "Used up", from the whole
 * available balance), the page's one "Recharge" beside it, then one line:
 * how long it lasts at this month's pace, or the warning when it runs low.
 * A plain block, set by the page beside the month's credits in one frame.
 * It follows the live balance the sidebar already reads.
 */
export const AiCreditsPrepaidCard = ({
  balance,
  hasPurchased,
  isNewcomer,
  justRecharged,
  canTopup,
  spentThisMonth,
}: AiCreditsPrepaidCardProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const format = useFormatter();
  // Inside the Louez app, the warning says what happens, never to recharge
  // (lib/native/purchases.ts).
  const purchasesAllowed = usePurchasesAllowed();
  const { balance: shown, hasUsedCredits } = useLiveAiCreditsBalance(balance);
  const { totalCredits, prepaidCredits } = shown;

  const newcomer = hasUsedCredits === null ? isNewcomer : !hasPurchased && !hasUsedCredits;
  const level = aiCreditsLevel(totalCredits);
  // A newcomer's wallet is never presented as a problem.
  const shownLevel: AiCreditsLevel = newcomer && level !== "unlimited" ? "ok" : level;

  // Back from a payment, the figure is lit for a moment, then settles.
  const [lit, setLit] = useState(justRecharged);
  useEffect(() => {
    if (!lit) return;
    const timer = window.setTimeout(() => setLit(false), RECHARGED_MS);
    return () => window.clearTimeout(timer);
  }, [lit]);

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
  // The runway's duration in ink, the sentence itself untouched.
  const runwayParts =
    runwayText && runway && "count" in runway
      ? splitAroundFirst(runwayText, format.number(runway.count))
      : null;
  const line = newcomer ? (
    t("topup.info")
  ) : runwayParts ? (
    <>
      {runwayParts.before}
      <span className="text-foreground font-medium whitespace-nowrap">{runwayParts.match}</span>
      {runwayParts.after}
    </>
  ) : (
    runwayText
  );

  const conversations = creditsEquivalent(prepaidCredits, 1) ?? 0;
  const details = [
    ...(conversations > 0 ? [t("conversationsHint", { count: conversations })] : []),
    t("topup.noExpiry"),
  ];

  const alert =
    shownLevel === "empty"
      ? t(purchasesAllowed ? "emptyBalanceHint" : "emptyBalanceHintInApp")
      : shownLevel === "low"
        ? t(purchasesAllowed ? "lowBalanceHint" : "lowBalanceHintInApp")
        : null;

  return (
    <section
      aria-labelledby={TITLE_ID}
      className="@container/prepaid flex min-w-0 flex-col gap-m p-xl"
    >
      <div className="flex items-center gap-s">
        <h2 id={TITLE_ID} className="text-muted-foreground text-body-m font-medium">
          {t("page.prepaidTitle")}
        </h2>
        <HelpPopover label={t("page.prepaidTitle")}>
          {details.map((detail) => (
            <PopoverDescription key={detail}>{detail}</PopoverDescription>
          ))}
        </HelpPopover>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-l gap-y-m">
        <div className="flex flex-wrap items-center gap-x-l gap-y-xs">
          <p
            className={cn(
              "-mx-m corner-m px-m",
              "text-body-m",
              "text-muted-foreground transition-colors duration-700",
              "motion-reduce:transition-none",
              lit && AI_WASH,
            )}
          >
            {t.rich("page.balanceValue", {
              count: Math.round(prepaidCredits * 10) / 10,
              value: (chunks) => (
                <span className="text-foreground me-xxs text-body-xxl leading-none font-heavy tabular-nums">
                  {chunks}
                </span>
              ),
            })}
          </p>
          {shownLevel === "low" && <Badge variant="warning">{t("lowBalance")}</Badge>}
          {/* The error wash with a deeper red ink: the token's red reads 4.2:1 on it. */}
          {shownLevel === "empty" && (
            <Badge variant="error" className="text-destructive-ink font-heavy">
              {t("emptyBalance")}
            </Badge>
          )}
        </div>
        {canTopup && (
          <RechargeButton label={t("recharge")} touch className="shrink-0 @max-xs/prepaid:w-full" />
        )}
      </div>
      {alert ? (
        <p role="status" className="text-foreground text-body-s">
          {alert}
        </p>
      ) : (
        line && <p className="text-muted-foreground max-w-prose text-body-s">{line}</p>
      )}
    </section>
  );
};

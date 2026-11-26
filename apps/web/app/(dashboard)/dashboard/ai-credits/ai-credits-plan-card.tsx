"use client";

import { Infinity as InfinityIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Card, CardAction, CardDescription, CardHeader, CardPanel, CardTitle } from "@louez/ui";
import { cn } from "@louez/utils";

import { AI_INK } from "@/components/dashboard/ai-credits/ai-tone";
import { formatCredits } from "@/components/dashboard/ai-credits/util.ai-credits";
import {
  monthlyUsedShare,
  type AiCreditsOffer,
} from "@/components/dashboard/ai-credits/util.ai-credits-offer";

import { AiCreditsOfferBanner } from "./ai-credits-offer-banner";
import {
  useLiveAiCreditsBalance,
  type AiCreditsBalanceSnapshot,
} from "./use-live-ai-credits-balance";

/** The month's gauge: 10px, the AI's rose on the well. */
const GAUGE_TRACK = "bg-well h-2.5 overflow-hidden rounded-full";
const GAUGE_FILL = "bg-[oklch(0.6_0.215_355)] dark:bg-[oklch(0.8_0.14_350)]";
/** Once the month's credits are all used, the state's amber takes over. */
const GAUGE_FULL = "bg-badge-warning-foreground";
/**
 * Unlimited: a full gauge whose rose-to-violet gradient flows slowly (the
 * sky's own drift, quicker), still for reduced motion.
 */
const GAUGE_FLOW =
  "bg-linear-to-r from-[oklch(0.7_0.15_350)] via-[oklch(0.56_0.2_345)] to-[oklch(0.6_0.17_300)] dark:from-[oklch(0.8_0.12_350)] dark:via-[oklch(0.7_0.17_345)] dark:to-[oklch(0.72_0.14_300)]";

interface AiCreditsPlanCardProps {
  /** The balance as the page was rendered; the live read replaces it. */
  balance: AiCreditsBalanceSnapshot;
  /** A plan that includes more monthly credits than the store's (`nextAiCreditsOffer`). */
  upgrade: AiCreditsOffer | null;
}

/**
 * First on the page, what the plan gives every month:
 *
 * - credits included each month: "180 used of 250" on a gauge, renewed on
 *   the 1st, with the higher plan's offer under it when there is one;
 * - an unlimited month: the same card, "Unlimited" on a full gauge;
 * - none (pay as you go): only the offer, on its own, when a plan has some.
 */
export const AiCreditsPlanCard = ({ balance, upgrade }: AiCreditsPlanCardProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const locale = useLocale();
  const { balance: shown } = useLiveAiCreditsBalance(balance);
  const { monthlyIncludedCredits, monthlyRemainingCredits } = shown;

  if (monthlyIncludedCredits === 0) {
    return upgrade ? <AiCreditsOfferBanner offer={upgrade} placement="standalone" /> : null;
  }

  const unlimited = monthlyIncludedCredits === null;
  const credits = (value: number) => formatCredits(value, locale);
  const included = monthlyIncludedCredits ?? 0;
  const remaining = monthlyRemainingCredits ?? 0;
  const used = Math.max(0, included - remaining);
  const share = unlimited ? 1 : monthlyUsedShare(included, remaining);

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle render={<h2 />}>{t("page.monthlyTitle")}</CardTitle>
        <CardDescription>
          {unlimited ? t("page.monthlyUnlimitedHint") : t("page.monthlyRenewal")}
        </CardDescription>
        <CardAction className="self-center">
          {unlimited ? (
            <p className="flex items-center gap-2">
              <InfinityIcon aria-hidden className={cn("size-5", AI_INK)} />
              <span className="text-xl leading-none font-extrabold tracking-tight">
                {t("unlimited")}
              </span>
            </p>
          ) : (
            <p className="text-muted-foreground text-sm whitespace-nowrap tabular-nums">
              {t.rich("page.monthlyUsedValue", {
                used: credits(used),
                included: credits(included),
                value: (chunks) => (
                  <span className="text-foreground me-0.5 text-2xl leading-none font-extrabold tracking-tight">
                    {chunks}
                  </span>
                ),
              })}
            </p>
          )}
        </CardAction>
      </CardHeader>
      <CardPanel className="space-y-5">
        {unlimited ? (
          <div aria-hidden className={GAUGE_TRACK}>
            <span
              className={cn(
                "block h-full w-[140%] -translate-x-[14%] motion-safe:animate-[sky-drift_14s_ease-in-out_infinite_alternate]",
                GAUGE_FLOW,
              )}
            />
          </div>
        ) : (
          <div
            role="meter"
            aria-label={t("page.monthlyTitle")}
            aria-valuemin={0}
            aria-valuemax={included}
            aria-valuenow={Math.min(used, included)}
            aria-valuetext={t("page.monthlyUsedHint", {
              used: credits(used),
              included: credits(included),
            })}
            className={GAUGE_TRACK}
          >
            <span
              className={cn(
                "block h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none",
                share >= 1 ? GAUGE_FULL : GAUGE_FILL,
              )}
              style={{ width: `${share * 100}%` }}
            />
          </div>
        )}
        {!unlimited && upgrade && <AiCreditsOfferBanner offer={upgrade} placement="inset" />}
      </CardPanel>
    </Card>
  );
};

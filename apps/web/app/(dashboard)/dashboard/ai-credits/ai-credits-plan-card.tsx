"use client";

import { Infinity as InfinityIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Meter, MeterIndicator, MeterTrack } from "@louez/ui/components/meter";
import { cn } from "@louez/utils";

import { AI_INK } from "@/components/dashboard/ai-credits/ai-tone";
import { formatCredits } from "@/components/dashboard/ai-credits/util.ai-credits";
import { monthlyUsedShare } from "@/components/dashboard/ai-credits/util.ai-credits-offer";

import {
  useLiveAiCreditsBalance,
  type AiCreditsBalanceSnapshot,
} from "./use-live-ai-credits-balance";

/** The month's gauge: 10px, on the muted ground (the AI keeps its colour for the
 * Prune Ciel; in the interface it is the one accent). Once the month's
 * credits are all used, the Meter's warning tone takes over. */
const GAUGE_TRACK = "bg-muted h-2.5 overflow-hidden corner-full";
/**
 * Unlimited: a full gauge in an ink gradient. It stays still: only a live
 * Ciel moves, one per view, and this gauge is not one.
 */
const GAUGE_FULL = "bg-linear-to-r from-primary/55 via-primary to-primary/45";

interface AiCreditsPlanCardProps {
  /** The balance as the page was rendered; the live read replaces it. */
  balance: AiCreditsBalanceSnapshot;
}

/**
 * The month's half of the balance: "180 used of 250" on a gauge, renewed on
 * the 1st, or "Unlimited" on a full gauge. A plain block: the page sets it
 * beside the prepaid credits in one frame. Nothing when the plan includes
 * none (pay as you go).
 */
export const AiCreditsPlanCard = ({ balance }: AiCreditsPlanCardProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const locale = useLocale();
  const { balance: shown } = useLiveAiCreditsBalance(balance);
  const { monthlyIncludedCredits, monthlyRemainingCredits } = shown;

  // No monthly credits (pay as you go): the page shows the offer on its own.
  if (monthlyIncludedCredits === 0) return null;

  const unlimited = monthlyIncludedCredits === null;
  const credits = (value: number) => formatCredits(value, locale);
  const included = monthlyIncludedCredits ?? 0;
  const remaining = monthlyRemainingCredits ?? 0;
  const used = Math.max(0, included - remaining);
  const share = unlimited ? 1 : monthlyUsedShare(included, remaining);

  return (
    <section aria-labelledby="ai-credits-monthly-title" className="min-w-0 space-y-m p-xl">
      <h2 id="ai-credits-monthly-title" className="text-muted-foreground text-body-m font-medium">
        {t("page.monthlyTitle")}
      </h2>
      {unlimited ? (
        <p className="flex items-center gap-m">
          <InfinityIcon aria-hidden className={cn("size-5", AI_INK)} />
          <span className="text-body-xxl leading-none font-heavy">{t("unlimited")}</span>
        </p>
      ) : (
        <p className="text-muted-foreground text-body-m whitespace-nowrap tabular-nums">
          {t.rich("page.monthlyUsedValue", {
            used: credits(used),
            included: credits(included),
            value: (chunks) => (
              <span className="text-foreground me-xxs text-body-xxl leading-none font-heavy">
                {chunks}
              </span>
            ),
          })}
        </p>
      )}
      {unlimited ? (
        <div aria-hidden className={GAUGE_TRACK}>
          <span className={cn("block h-full", GAUGE_FULL)} />
        </div>
      ) : (
        <Meter
          aria-label={t("page.monthlyTitle")}
          min={0}
          max={included}
          value={Math.min(used, included)}
          getAriaValueText={() =>
            t("page.monthlyUsedHint", {
              used: credits(used),
              included: credits(included),
            })
          }
          size="md"
          tone={share >= 1 ? "warning" : "default"}
        >
          <MeterTrack className={GAUGE_TRACK}>
            <MeterIndicator className="corner-full motion-reduce:transition-none" />
          </MeterTrack>
        </Meter>
      )}
      <p className="text-muted-foreground text-body-s">
        {unlimited ? t("page.monthlyUnlimitedHint") : t("page.monthlyRenewal")}
      </p>
    </section>
  );
};

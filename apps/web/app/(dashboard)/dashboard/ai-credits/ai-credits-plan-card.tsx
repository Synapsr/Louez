"use client";

import { Infinity as InfinityIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Card, CardAction, CardDescription, CardHeader, CardPanel, CardTitle } from "@louez/ui";
import { Meter, MeterIndicator, MeterTrack } from "@louez/ui/components/meter";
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
            <p className="flex items-center gap-m">
              <InfinityIcon aria-hidden className={cn("size-5", AI_INK)} />
              <span className="text-body-xl leading-none font-heavy">{t("unlimited")}</span>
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
        </CardAction>
      </CardHeader>
      <CardPanel className="space-y-xxl">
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
        {!unlimited && upgrade && <AiCreditsOfferBanner offer={upgrade} placement="inset" />}
      </CardPanel>
    </Card>
  );
};

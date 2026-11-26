"use client";

import { useFormatter, useTranslations } from "next-intl";

import type { AiCreditsPackPrice } from "@/components/dashboard/ai-credits/util.ai-credits-packs";

/**
 * The sentence that says what automatic recharge does and what it costs,
 * its figures in ink: "When your balance drops below 5 credits, Louez adds
 * 300 credits and charges €27.00 to your card."
 */
export const AutoTopupSummary = ({
  threshold,
  pack,
}: {
  threshold: number;
  pack: AiCreditsPackPrice;
}) => {
  const t = useTranslations("dashboard.aiCredits");
  const format = useFormatter();

  return t.rich("autoTopup.summary", {
    threshold: Math.max(0, threshold),
    credits: pack.credits,
    amount: format.number(pack.priceCents / 100, { style: "currency", currency: "EUR" }),
    strong: (chunks) => (
      <strong className="text-foreground font-semibold whitespace-nowrap tabular-nums">
        {chunks}
      </strong>
    ),
  });
};

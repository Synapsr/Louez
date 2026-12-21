"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

/**
 * "Can be turned off at any time", with the link to the credit balance when
 * that page exists: without AI credits (billing off), it answers a 404.
 */
export const AiCostNote = ({ creditsPageAvailable }: { creditsPageAvailable: boolean }) => {
  const t = useTranslations("dashboard.aiAssistant.intro.advisor");

  if (!creditsPageAvailable) return t("trust.reversible");

  return t.rich("trust.cost", {
    link: (chunks) => (
      <Link
        href="/dashboard/ai-credits"
        className="text-foreground font-medium underline-offset-2 hover:underline"
      >
        {chunks}
      </Link>
    ),
  });
};

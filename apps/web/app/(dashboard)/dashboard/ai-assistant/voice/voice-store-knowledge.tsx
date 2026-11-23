"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

/**
 * Where the agent's knowledge comes from: the store's facts and the advisor's
 * "Instructions pour votre boutique", which the phone agent reads too
 * (live-config.ts) — edited on the advisor's page, linked from here.
 */
export const VoiceStoreKnowledge = () => {
  const t = useTranslations("dashboard.settings.aiVoiceAgent.pickup");
  const tAdvisor = useTranslations("dashboard.settings.aiAdvisor");
  const tNavigation = useTranslations("dashboard.navigation");

  return (
    <div className="bg-well space-y-1 rounded-xl p-3 text-sm sm:p-4">
      <p className="font-semibold">{t("knowledgeTitle")}</p>
      <p className="text-muted-foreground">
        {t.rich("knowledgeBody", {
          instructions: tAdvisor("storeContext"),
          strong: (chunks) => <strong className="text-foreground font-semibold">{chunks}</strong>,
        })}
      </p>
      <Link
        href="/dashboard/ai-assistant/advisor"
        className="text-primary-ink inline-flex min-h-11 items-center gap-1 font-semibold underline-offset-2 hover:underline sm:min-h-8"
      >
        {t("knowledgeLink", { page: tNavigation("aiAdvisor") })}
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
};

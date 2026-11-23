"use client";

import Link from "next/link";

import { ArrowRight, CreditCard, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { openAiCreditsTopup } from "@/components/dashboard/ai-credits-topup-host";
import type { AiCreditsSuggestion } from "@/components/dashboard/ai-credits/util.ai-credits-recap";

import { AUTO_TOPUP_SECTION_ID } from "./ai-credits-auto-topup";

const BUTTON = "max-sm:h-11";

const LINKS = {
  advisor: "/dashboard/ai-assistant/advisor",
  voice: "/dashboard/ai-assistant/voice",
  photos: "/dashboard/products",
} as const;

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

/** The recap's next steps (at most two, chosen by `aiCreditsSuggestions`). */
export const AiCreditsRecapSuggestions = ({
  suggestions,
}: {
  suggestions: AiCreditsSuggestion[];
}) => {
  const t = useTranslations("dashboard.aiCredits");
  const tIntro = useTranslations("dashboard.aiAssistant.intro");

  if (suggestions.length === 0) return null;

  const labels: Record<keyof typeof LINKS, string> = {
    advisor: tIntro("advisor.cta"),
    voice: tIntro("voice.cta"),
    photos: t("page.recapSuggestPhotos"),
  };

  return (
    <div className="flex flex-wrap gap-2">
      {suggestions.map((suggestion) => {
        if (suggestion === "recharge") {
          return (
            <Button
              key={suggestion}
              type="button"
              variant="outline"
              size="sm"
              className={BUTTON}
              onClick={openAiCreditsTopup}
            >
              <CreditCard aria-hidden />
              {t("recharge")}
            </Button>
          );
        }
        if (suggestion === "autoTopup") {
          return (
            <Button
              key={suggestion}
              type="button"
              variant="outline"
              size="sm"
              className={BUTTON}
              onClick={focusAutoTopup}
            >
              <RefreshCw aria-hidden />
              {t("page.recapSuggestAutoTopup")}
            </Button>
          );
        }
        return (
          <Button
            key={suggestion}
            variant="outline"
            size="sm"
            className={BUTTON}
            render={<Link href={LINKS[suggestion]} />}
          >
            {labels[suggestion]}
            <ArrowRight aria-hidden />
          </Button>
        );
      })}
    </div>
  );
};

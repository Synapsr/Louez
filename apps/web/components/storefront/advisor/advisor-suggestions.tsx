"use client";

import { ShieldCheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import type { AdvisorIntent } from "@/contexts/advisor-context";

interface AdvisorSuggestionsProps {
  intent: AdvisorIntent;
  onPick: (prompt: string) => void;
}

const SUGGESTION_CLASS_NAME =
  "min-h-11 corner-full edge-s px-xl text-left text-body-m text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:min-h-9";

/**
 * Opening chips. Opened from checkout, the customer comes to check a choice,
 * so the validation chip is the only one; from the launcher, the three
 * general ones.
 */
export const AdvisorSuggestions = ({ intent, onPick }: AdvisorSuggestionsProps) => {
  const t = useTranslations("storefront.advisor");

  const suggestions = [
    { key: "recommend", prompt: t("suggestions.recommend") },
    { key: "question", prompt: t("suggestions.question") },
    { key: "practical", prompt: t("suggestions.practical") },
  ] as const;

  return (
    <div data-slot="advisor-suggestions" className="mt-xl flex flex-col items-start gap-m">
      {intent === "checkout" ? (
        <button
          type="button"
          onClick={() => onPick(t("validateChip"))}
          className={cn(
            SUGGESTION_CLASS_NAME,
            "flex items-center gap-m",
            "font-medium",
            "border-primary/40 bg-primary/5 text-primary",
            "hover:bg-primary/10 hover:text-primary",
          )}
        >
          <ShieldCheckIcon aria-hidden className="size-4 shrink-0" />
          {t("validateChip")}
        </button>
      ) : (
        suggestions.map((suggestion) => (
          <button
            key={suggestion.key}
            type="button"
            onClick={() => onPick(suggestion.prompt)}
            className={SUGGESTION_CLASS_NAME}
          >
            {suggestion.prompt}
          </button>
        ))
      )}
    </div>
  );
};

"use client";

import { MessageCircleQuestionIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

interface AdvisorRecommendedCardProps {
  onAsk?: () => void;
  onDismiss?: () => void;
}

/**
 * Recommended mode at checkout, in two tiers: the question across the full
 * width, then "Demander conseil" and a 44 px "Ignorer" cross.
 */
export const AdvisorRecommendedCard = ({ onAsk, onDismiss }: AdvisorRecommendedCardProps) => {
  const t = useTranslations("storefront.checkout.advisor");

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3 sm:px-4">
      <p className="flex gap-2.5 text-sm text-foreground">
        <MessageCircleQuestionIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
        {t("recommendedHint")}
      </p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11 flex-1 sm:h-9 sm:flex-none"
          onClick={onAsk}
        >
          {t("askAdvisor")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label={t("dismiss")}
          className="ml-auto text-muted-foreground sm:size-9"
          onClick={onDismiss}
        >
          <XIcon className="size-4" />
        </Button>
      </div>
    </div>
  );
};

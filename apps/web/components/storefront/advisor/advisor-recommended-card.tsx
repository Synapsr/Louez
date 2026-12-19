"use client";

import { MessageCircleQuestionIcon, XIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertAction, AlertDescription, Button } from "@louez/ui";

interface AdvisorRecommendedCardProps {
  onAsk?: () => void;
  onDismiss?: () => void;
}

/**
 * Recommended mode at checkout: the question, then "Demander conseil" and a
 * 44 px "Ignorer" cross (below it on mobile, beside it from `sm`).
 */
export const AdvisorRecommendedCard = ({ onAsk, onDismiss }: AdvisorRecommendedCardProps) => {
  const t = useTranslations("storefront.checkout.advisor");

  return (
    // A suggestion, not a live announcement: no `alert` role.
    <Alert variant="info" role={undefined}>
      <MessageCircleQuestionIcon />
      <AlertDescription>{t("recommendedHint")}</AlertDescription>
      <AlertAction className="items-center gap-m">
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
      </AlertAction>
    </Alert>
  );
};

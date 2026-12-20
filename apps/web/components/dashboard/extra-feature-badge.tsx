"use client";

import { useTranslations } from "next-intl";

import { Badge, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { GiftIcon } from "@louez/ui/icons";

/**
 * On the screen of a feature the store has in addition to its plan
 * (StorePlan.extraFeatures), where the plan's lock would be.
 */
export const ExtraFeatureBadge = () => {
  const t = useTranslations("dashboard.settings.subscription.extraFeatures");
  return (
    <Tooltip>
      <TooltipTrigger render={<Badge variant="default" tabIndex={0} className="gap-xs" />}>
        <GiftIcon className="size-3.5" aria-hidden />
        {t("badge")}
      </TooltipTrigger>
      <TooltipContent>{t("tooltip")}</TooltipContent>
    </Tooltip>
  );
};

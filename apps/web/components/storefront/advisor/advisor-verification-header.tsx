"use client";

import { ShieldCheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";

interface AdvisorVerificationHeaderProps {
  /** Hidden while the reservation changed: the stale notice takes its place. */
  showDescription?: boolean;
}

/** Required mode: the one header of the checkout verification. */
export const AdvisorVerificationHeader = ({
  showDescription = true,
}: AdvisorVerificationHeaderProps) => {
  const t = useTranslations("storefront.checkout.advisor");

  return (
    <div className="flex items-start gap-l">
      <IconTile size="sm" shape="round" tone="primary">
        <ShieldCheckIcon />
      </IconTile>
      <div className="min-w-0 flex-1 pt-s">
        <p className="text-body-m font-medium text-foreground">{t("requiredTitle")}</p>
        {showDescription ? (
          <p className="mt-xxs text-body-s text-muted-foreground">{t("verifyNotice")}</p>
        ) : null}
      </div>
      <Badge variant="info" className="mt-xs shrink-0">
        {t("badgeRequired")}
      </Badge>
    </div>
  );
};

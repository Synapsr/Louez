"use client";

import { ShieldCheckIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";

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
    <div className="flex items-start gap-2.5">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10">
        <ShieldCheckIcon aria-hidden className="size-4 text-primary" />
      </div>
      <div className="min-w-0 flex-1 pt-1.5">
        <p className="text-sm font-medium text-foreground">{t("requiredTitle")}</p>
        {showDescription ? (
          <p className="mt-0.5 text-xs text-muted-foreground">{t("verifyNotice")}</p>
        ) : null}
      </div>
      <Badge variant="info" className="mt-1 shrink-0">
        {t("badgeRequired")}
      </Badge>
    </div>
  );
};

"use client";

import Link from "next/link";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Badge, Button, toastManager } from "@louez/ui";
import { cn } from "@louez/utils";

import { apiErrorKey } from "@/lib/orpc/errors";
import { accountMutations } from "@/lib/queries/account.queries";

export interface LaunchSeatsOfferProps {
  /** Seats still open in the reeent launch cohort. */
  remaining: number;
  className?: string;
}

/**
 * "Offre de lancement": the home's invitation to publish on reeent while launch seats
 * remain. The line leads to the sales channels page, where the offer can always be
 * found (`MarketplaceCohortNotice`), and can be closed.
 */
export const LaunchSeatsOffer = ({ remaining, className }: LaunchSeatsOfferProps) => {
  const t = useTranslations("dashboard.settings.salesChannels.cohort");
  const tErrors = useTranslations("errors");
  const format = useFormatter();
  // The line stays until the close is saved: a failed save keeps it and says so.
  const dismissal = useMutation({
    ...accountMutations.dismissNotice(),
    onError: (error) => {
      const key = apiErrorKey(error);
      toastManager.add({
        title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
        type: "error",
      });
    },
  });

  if (remaining <= 0 || dismissal.isSuccess) return null;

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Link
        href="/dashboard/settings/marketplace"
        className="group text-muted-foreground hover:text-foreground text-sm"
      >
        <Badge variant="success" className="me-2 align-middle">
          {t("incentiveBadge")}
        </Badge>
        {t("incentiveLine", { remaining: format.number(remaining) })}
        <ArrowRight className="ms-1 inline size-3.5 align-[-2px] transition-transform group-hover:translate-x-0.5" />
      </Link>
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={() => dismissal.mutate({ noticeId: "reeent-cohort-seats" })}
        disabled={dismissal.isPending}
        aria-label={t("dismiss")}
        title={t("dismiss")}
        className="text-muted-foreground -my-1 ms-auto shrink-0"
      >
        <X />
      </Button>
    </div>
  );
};

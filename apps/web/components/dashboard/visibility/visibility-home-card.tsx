"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import type { VisibilityView } from "@louez/api/contracts/visibility";
import { Button, toastManager } from "@louez/ui";

import { HomeOfferDismiss } from "@/components/dashboard/home/home-offer-dismiss";
import { HomeOfferTile } from "@/components/dashboard/home/home-offer-tile";
import { VisibilityVignette } from "@/components/dashboard/home/home-offer-vignettes";
import { apiErrorKey } from "@/lib/orpc/errors";
import { accountMutations } from "@/lib/queries/account.queries";

import { useVisibilityAnalytics } from "./use-visibility-analytics";
import {
  VISIBILITY_GUIDE_NOTICE_ID,
  nextVisibilityStep,
  visibilityCounts,
} from "./util.visibility-steps";

interface VisibilityHomeCardProps {
  storeId: string;
  /** Read by the page on the server. */
  view: VisibilityView;
  /**
   * The reeent launch offer's seats still open to this store, shown as one
   * more channel to be seen on; null when the store may not see it.
   */
  launchOfferSeats: number | null;
  /** False for the development preview: shown, never counted. */
  countShown?: boolean;
  className?: string;
}

/**
 * The home's way into "Se faire connaître": the next step only, why it
 * matters, and a button naming it that opens the guide; the reeent launch
 * offer as a small link under it while the store may take a seat. Gone once
 * every step is done or skipped, or once the user closes it for good.
 */
export const VisibilityHomeCard = ({
  storeId,
  view,
  launchOfferSeats,
  countShown = true,
  className,
}: VisibilityHomeCardProps) => {
  const t = useTranslations("dashboard.visibility");
  const tCohort = useTranslations("dashboard.settings.salesChannels.cohort");
  const format = useFormatter();
  const tErrors = useTranslations("errors");
  const analytics = useVisibilityAnalytics(storeId);
  const next = nextVisibilityStep(view.steps);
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

  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current || !next || !countShown) return;
    tracked.current = true;
    analytics.viewed("home_card", visibilityCounts(view.steps));
  }, [analytics, next, view.steps, countShown]);

  if (!next || dismissal.isSuccess) return null;

  return (
    <HomeOfferTile
      tone="louez"
      vignette={<VisibilityVignette />}
      title={t("homeCard.title")}
      text={t(`steps.${next.key}.description`)}
      actions={
        <Button size="sm" render={<Link href="/dashboard/visibility" />}>
          {t(`homeCard.actions.${next.key}`)}
        </Button>
      }
      dismiss={
        <HomeOfferDismiss
          label={t("homeCard.dismiss")}
          disabled={dismissal.isPending}
          onDismiss={() => dismissal.mutate({ noticeId: VISIBILITY_GUIDE_NOTICE_ID })}
        />
      }
      className={className}
    >
      {launchOfferSeats !== null && (
        <Link
          href="/dashboard/settings/marketplace"
          // The line was written to follow a badge, in lower case: capitalised on its own.
          className="group text-muted-foreground hover:text-foreground focus-visible:ring-ring block corner-s text-body-s first-letter:uppercase focus-visible:ring-2 focus-visible:outline-none"
        >
          {tCohort("incentiveLine", { remaining: format.number(launchOfferSeats) })}
          <ArrowRight className="ms-xs inline size-3.5 align-[-2px] transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </HomeOfferTile>
  );
};

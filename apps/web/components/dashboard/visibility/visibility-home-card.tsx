"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight, Megaphone } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import type { VisibilityView } from "@louez/api/contracts/visibility";
import { Badge, Button, toastManager } from "@louez/ui";

import { HomeOfferDismiss } from "@/components/dashboard/home/home-offer-dismiss";
import {
  HOME_TILE_ACTION_CLASS,
  HomeOfferTile,
  HomeTileIconMark,
} from "@/components/dashboard/home/home-offer-tile";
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
  className?: string;
}

/**
 * The home's way into "Se faire connaître": the next step only, and the
 * reeent launch offer under it while the store may take a seat. Gone once
 * every step is done or skipped, or once the user closes it for good.
 */
export const VisibilityHomeCard = ({
  storeId,
  view,
  launchOfferSeats,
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
    if (tracked.current || !next) return;
    tracked.current = true;
    analytics.viewed("home_card", visibilityCounts(view.steps));
  }, [analytics, next, view.steps]);

  if (!next || dismissal.isSuccess) return null;

  return (
    <HomeOfferTile
      tone="louez"
      mark={<HomeTileIconMark icon={Megaphone} />}
      title={t("homeCard.title")}
      text={t("homeCard.next", { step: t(`steps.${next.key}.title`) })}
      fullText
      action={
        <Button
          variant="link"
          size="sm"
          className={HOME_TILE_ACTION_CLASS}
          render={<Link href="/dashboard/visibility" />}
        >
          {t("homeCard.action")}
          <ArrowRight />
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
          className="group text-muted-foreground hover:text-foreground mt-2 block text-[0.8125rem] leading-snug"
        >
          <Badge variant="success" className="me-2 align-middle">
            {tCohort("incentiveBadge")}
          </Badge>
          {tCohort("incentiveLine", { remaining: format.number(launchOfferSeats) })}
          <ArrowRight className="ms-1 inline size-3.5 align-[-2px] transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </HomeOfferTile>
  );
};

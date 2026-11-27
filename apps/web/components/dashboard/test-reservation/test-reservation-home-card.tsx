"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { FlaskConical } from "lucide-react";

import type { GetTestReservationOutput } from "@louez/api/contracts/test-reservations";
import { toastManager } from "@louez/ui";

import { HomeOfferDismiss } from "@/components/dashboard/home/home-offer-dismiss";
import {
  HOME_TILE_ACTION_CLASS,
  HomeOfferTile,
  HomeTileIconMark,
} from "@/components/dashboard/home/home-offer-tile";
import { TEST_RESERVATION_NOTICE_ID } from "@/components/dashboard/home/util.next-step";
import { apiErrorKey } from "@/lib/orpc/errors";
import { accountMutations } from "@/lib/queries/account.queries";
import { testReservationQueries } from "@/lib/queries/test-reservations.queries";

import { StartTestReservationButton } from "./start-test-reservation-button";

interface TestReservationHomeCardProps {
  /** Read by the page on the server. */
  initialState: GetTestReservationOutput;
  className?: string;
}

/**
 * The home's first step once the store has a product and no real
 * reservation yet: book as a customer would, then manage it here. Closed for
 * good by the user, who still finds the test in the "Mise en route" checklist.
 */
export const TestReservationHomeCard = ({
  initialState,
  className,
}: TestReservationHomeCardProps) => {
  const t = useTranslations("dashboard.testReservation.homeCard");
  const tErrors = useTranslations("errors");
  // Seeds the button's own read of the same query.
  useQuery({ ...testReservationQueries.get(), initialData: initialState });
  // The card stays until the close is saved: a failed save keeps it and says so.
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

  if (dismissal.isSuccess) return null;

  return (
    <HomeOfferTile
      tone="louez"
      mark={<HomeTileIconMark icon={FlaskConical} />}
      title={t("title")}
      text={t("description")}
      fullText
      action={
        <StartTestReservationButton size="sm" variant="link" className={HOME_TILE_ACTION_CLASS} />
      }
      dismiss={
        <HomeOfferDismiss
          label={t("dismiss")}
          disabled={dismissal.isPending}
          onDismiss={() => dismissal.mutate({ noticeId: TEST_RESERVATION_NOTICE_ID })}
        />
      }
      className={className}
    />
  );
};

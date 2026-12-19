"use client";

import Link from "next/link";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import type { GetTestReservationOutput } from "@louez/api/contracts/test-reservations";
import { Button, toastManager } from "@louez/ui";

import { HomeOfferTile } from "@/components/dashboard/home/home-offer-tile";
import { TestReservationVignette } from "@/components/dashboard/home/home-offer-vignettes";
import { TEST_RESERVATION_NOTICE_ID } from "@/components/dashboard/home/util.next-step";
import { apiErrorKey } from "@/lib/orpc/errors";
import { accountMutations } from "@/lib/queries/account.queries";
import { testReservationQueries } from "@/lib/queries/test-reservations.queries";

import { useTestReservationAction } from "./start-test-reservation-button";

interface TestReservationHomeCardProps {
  /** Read by the page on the server. */
  initialState: GetTestReservationOutput;
  className?: string;
}

/**
 * The home's first step once the store has a product and no real
 * reservation yet: book as a customer would, then manage it here. Its button
 * starts the test, or opens the one still running; "Plus tard" closes the
 * card for good (the close button would say it twice, so it has none). The
 * test stays in the "Mise en route" checklist.
 */
export const TestReservationHomeCard = ({
  initialState,
  className,
}: TestReservationHomeCardProps) => {
  const t = useTranslations("dashboard.testReservation.homeCard");
  const tErrors = useTranslations("errors");
  // Seeds the action's own read of the same query.
  useQuery({ ...testReservationQueries.get(), initialData: initialState });
  const action = useTestReservationAction();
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
      vignette={<TestReservationVignette />}
      title={t("title")}
      text={t("text")}
      actions={
        <>
          {action &&
            ("href" in action ? (
              <Button size="sm" render={<Link href={action.href} />}>
                {action.label}
              </Button>
            ) : (
              <Button size="sm" onClick={action.onClick} isPending={action.pending}>
                {t("start")}
              </Button>
            ))}
          <Button
            size="sm"
            variant="ghost"
            disabled={dismissal.isPending}
            onClick={() => dismissal.mutate({ noticeId: TEST_RESERVATION_NOTICE_ID })}
          >
            {t("later")}
          </Button>
        </>
      }
      className={className}
    />
  );
};

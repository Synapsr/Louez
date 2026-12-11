"use client";

import Link from "next/link";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertAction, AlertDescription, AlertTitle, Button, toastManager } from "@louez/ui";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { apiErrorMessageKey } from "@/lib/orpc/errors";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import { formatStoreDate } from "@/lib/utils/store-date";

interface ReservationArchivedBannerProps {
  reservationId: string;
  archivedAt: Date | string;
  storeTimezone?: string;
  /** The member may write: the restore button shows. */
  canRestore: boolean;
}

/**
 * Says the reservation is archived, and since when: everything else on its
 * page (status, amounts, payments, balance, documents) reads as it did.
 * Restoring puts it back in the daily list and the planning, as it was.
 */
export const ReservationArchivedBanner = ({
  reservationId,
  archivedAt,
  storeTimezone,
  canRestore,
}: ReservationArchivedBannerProps) => {
  const t = useTranslations("dashboard.reservations.archive");
  const tAll = useTranslations();
  const { intl: formatLocale } = useFormatLocale();
  const queryClient = useQueryClient();

  const restore = useMutation(
    orpc.dashboard.reservations.restore.mutationOptions({
      onSuccess: async () => {
        toastManager.add({ title: t("restored"), type: "success" });
        await invalidateReservationAll(queryClient, reservationId);
      },
      onError: (error) => {
        toastManager.add({
          title: tAll(apiErrorMessageKey(error, (key) => tAll.has(key))),
          type: "error",
        });
      },
    }),
  );

  return (
    <Alert variant="info" data-reservation-archived>
      <Archive />
      <AlertTitle>
        {t("banner.title", {
          date: formatStoreDate(archivedAt, storeTimezone, "MEDIUM_DATE", formatLocale),
        })}
      </AlertTitle>
      <AlertDescription>
        <p>{t("banner.description")}</p>
        <Link href="/dashboard/reservations/archive" className="w-fit underline">
          {t("banner.openArchive")}
        </Link>
      </AlertDescription>
      {canRestore && (
        <AlertAction>
          <Button
            size="sm"
            variant="outline"
            disabled={restore.isPending}
            onClick={() => restore.mutate({ id: reservationId })}
          >
            {restore.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArchiveRestore className="h-4 w-4" />
            )}
            {t("restore")}
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
};

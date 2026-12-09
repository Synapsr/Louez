"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, Info, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  ARCHIVE_BLOCKER_TEXTS,
  type ReservationArchiveBlocker,
} from "@louez/api/contracts/reservation-archive";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  toastManager,
} from "@louez/ui";

import { apiErrorMessageKey } from "@/lib/orpc/errors";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";

interface ReservationArchiveCardProps {
  reservationId: string;
  /**
   * What keeps it out of the archive now, as the server reads it
   * (`archiveBlockers`); the archive's write checks them again under its lock.
   */
  blockers: readonly ReservationArchiveBlocker[];
}

/**
 * Archives a closed reservation that is not archived: out of the daily list
 * and the planning, its money and documents as they are. While money about it
 * is open, the button stays disabled and says why.
 */
export const ReservationArchiveCard = ({
  reservationId,
  blockers,
}: ReservationArchiveCardProps) => {
  const t = useTranslations("dashboard.reservations.archive");
  const tAll = useTranslations();
  const queryClient = useQueryClient();

  const archive = useMutation(
    orpc.dashboard.reservations.archive.mutationOptions({
      onSuccess: async () => {
        toastManager.add({ title: t("archived"), type: "success" });
        await invalidateReservationAll(queryClient, reservationId);
      },
      onError: async (error) => {
        toastManager.add({
          title: tAll(apiErrorMessageKey(error, (key) => tAll.has(key))),
          type: "error",
        });
        // What the server refused on may have changed since the page was read.
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  const blocked = blockers.length > 0;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Archive className="h-4 w-4" />
          {t("card.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-muted-foreground text-sm">{t("card.description")}</p>
        {blocked && (
          <Alert variant="warning">
            <Info />
            <AlertTitle>{t("card.blockedTitle")}</AlertTitle>
            <AlertDescription>
              <ul className="list-disc space-y-1 pl-4">
                {blockers.map((blocker) => (
                  <li key={blocker}>{tAll(ARCHIVE_BLOCKER_TEXTS[blocker].i18nKey)}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
        <Button
          variant="outline"
          className="w-full"
          disabled={blocked || archive.isPending}
          onClick={() => archive.mutate({ id: reservationId })}
        >
          {archive.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Archive className="h-4 w-4" />
          )}
          {t("card.action")}
        </Button>
      </CardContent>
    </Card>
  );
};

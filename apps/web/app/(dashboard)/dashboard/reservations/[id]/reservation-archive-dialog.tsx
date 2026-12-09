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
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  toastManager,
} from "@louez/ui";

import { apiErrorMessageKey } from "@/lib/orpc/errors";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";

interface ReservationArchiveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reservationId: string;
  /**
   * What keeps it out of the archive now, as the server reads it
   * (`archiveBlockers`); the archive's write checks them again under its lock.
   */
  blockers: readonly ReservationArchiveBlocker[];
}

/**
 * Confirms archiving a closed reservation: out of the daily list and the
 * planning, its money and documents as they are. While money about it is
 * open, it says why and the confirm button stays disabled.
 */
export const ReservationArchiveDialog = ({
  open,
  onOpenChange,
  reservationId,
  blockers,
}: ReservationArchiveDialogProps) => {
  const t = useTranslations("dashboard.reservations.archive");
  const tCommon = useTranslations("common");
  const tAll = useTranslations();
  const queryClient = useQueryClient();

  const archive = useMutation(
    orpc.dashboard.reservations.archive.mutationOptions({
      onSuccess: async () => {
        onOpenChange(false);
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
    <Dialog open={open} onOpenChange={(next) => !archive.isPending && onOpenChange(next)}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("dialog.title")}</DialogTitle>
          <DialogDescription>{t("dialog.description")}</DialogDescription>
        </DialogHeader>
        {blocked && (
          <DialogPanel>
            <Alert variant="warning">
              <Info />
              <AlertTitle>{t("dialog.blockedTitle")}</AlertTitle>
              <AlertDescription>
                <ul className="list-disc space-y-1 pl-4">
                  {blockers.map((blocker) => (
                    <li key={blocker}>{tAll(ARCHIVE_BLOCKER_TEXTS[blocker].i18nKey)}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          </DialogPanel>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={archive.isPending}
            onClick={() => onOpenChange(false)}
          >
            {tCommon("cancel")}
          </Button>
          <Button
            disabled={blocked || archive.isPending}
            onClick={() => archive.mutate({ id: reservationId })}
          >
            {archive.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
            {t("action")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};

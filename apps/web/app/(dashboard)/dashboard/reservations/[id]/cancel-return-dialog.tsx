"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type { ReservationReturn } from "@louez/api/contracts/reservations";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  toastManager,
} from "@louez/ui";

import { ReservationOverbookingDialog } from "@/components/dashboard/reservation-overbooking-dialog";
import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { apiErrorKey } from "@/lib/orpc/errors";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import {
  overridesAfter,
  readStatusStockRefusal,
  type StatusStockOverrides,
  type StatusStockRefusal,
} from "@/lib/reservations/status-stock-refusal";
import { formatStoreDate } from "@/lib/utils/store-date";

interface CancelReturnDialogProps {
  reservationId: string;
  entry: ReservationReturn;
  productName: string;
  endDate: Date;
  /** The return came late and charges the customer: its fees go with it. */
  chargesLateFee: boolean;
  onClose: () => void;
}

/**
 * A partial return undone, recorded by mistake: asked first, then sent. The
 * stock it freed may have been booked since: the refusal lists the line short,
 * and the store may hold it again all the same, over the stock or past the
 * turnover buffer, as it confirms a reservation over them.
 */
export const CancelReturnDialog = ({
  reservationId,
  entry,
  productName,
  endDate,
  chargesLateFee,
  onClose,
}: CancelReturnDialogProps) => {
  const t = useTranslations("dashboard.reservations.partialReturn");
  const tErrors = useTranslations("errors");
  const timezone = useStoreTimezone();
  const { intl: formatLocale } = useFormatLocale();
  const queryClient = useQueryClient();
  // The stock or the turnover buffer refused it: the refusal and the flags it was sent with.
  const [stockRefusal, setStockRefusal] = useState<{
    refusal: StatusStockRefusal;
    sent: StatusStockOverrides;
  } | null>(null);

  const cancelMutation = useMutation(orpc.dashboard.reservations.cancelReturn.mutationOptions());
  const pending = cancelMutation.isPending;

  const send = async (overrides: StatusStockOverrides) => {
    try {
      await cancelMutation.mutateAsync({ id: reservationId, returnId: entry.id, ...overrides });
      toastManager.add({ title: t("cancelSuccess"), type: "success" });
      await invalidateReservationAll(queryClient, reservationId);
      onClose();
    } catch (error) {
      const refusal = readStatusStockRefusal(error);
      if (refusal) {
        setStockRefusal({ refusal, sent: overrides });
        return;
      }
      const key = apiErrorKey(error);
      toastManager.add({
        title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
        type: "error",
      });
      onClose();
    }
  };

  if (stockRefusal) {
    return (
      <ReservationOverbookingDialog
        open
        onOpenChange={(open) => !open && !pending && onClose()}
        shortfalls={stockRefusal.refusal.shortfalls}
        intent={stockRefusal.refusal.kind === "buffer" ? "undoReturnPastBuffer" : "undoReturn"}
        isPending={pending}
        onConfirm={() => void send(overridesAfter(stockRefusal.refusal, stockRefusal.sent))}
      />
    );
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("cancelTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("cancelDescription", {
              quantity: entry.quantity,
              product: productName,
              date: formatStoreDate(endDate, timezone, "SHORT_DATETIME", formatLocale),
            })}
            {chargesLateFee ? ` ${t("cancelLateFee")}` : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button type="button" variant="ghost" data-dismiss disabled={pending} onClick={onClose}>
            {t("keepReturn")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            isPending={pending}
            onClick={() => void send({})}
          >
            {t("cancelConfirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

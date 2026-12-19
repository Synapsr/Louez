"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Textarea,
  toastManager,
} from "@louez/ui";

import { useLeaveGuard } from "@/hooks/use-leave-guard";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import { reservationAnalyticsActions } from "@/lib/product-analytics/analytics-events";
import {
  captureReservationActionFailed,
  captureReservationActionStarted,
  captureReservationActionSucceeded,
} from "@/lib/product-analytics/reservation-analytics-client";

interface ReservationNotesDialogProps {
  reservationId: string;
  initialNotes: string;
  onClose: () => void;
}

/**
 * The team's internal note on the reservation, which the customer never sees,
 * edited from its Documents row. Mounted per opening: it starts from the note
 * as read, saved optimistically. What was typed never vanishes: closing it
 * unsaved (Esc, a click outside, « Annuler », a link) asks first.
 */
export const ReservationNotesDialog = ({
  reservationId,
  initialNotes,
  onClose,
}: ReservationNotesDialogProps) => {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const queryClient = useQueryClient();
  const fieldId = useId();
  const hintId = useId();
  const [notes, setNotes] = useState(initialNotes);
  const detailKey = orpc.dashboard.reservations.get.key({ input: { id: reservationId } });

  const updateNotes = useMutation(
    orpc.dashboard.reservations.updateNotes.mutationOptions({
      onMutate: async (input) => {
        await queryClient.cancelQueries({ queryKey: detailKey });
        const previous = queryClient.getQueryData(detailKey);
        queryClient.setQueryData(detailKey, (current: any) =>
          current ? { ...current, internalNotes: input.notes } : current,
        );
        return { previous };
      },
      onError: (_error, _input, ctx) => {
        if (ctx?.previous) queryClient.setQueryData(detailKey, ctx.previous);
      },
      onSuccess: () => invalidateReservationAll(queryClient, reservationId),
    }),
  );

  /** Saves the note; true once it is kept. */
  const save = async () => {
    const properties = { has_notes: notes.trim().length > 0 };
    captureReservationActionStarted({
      reservationId,
      action: reservationAnalyticsActions.updateNotes,
      properties,
    });
    try {
      await updateNotes.mutateAsync({ id: reservationId, notes });
      captureReservationActionSucceeded({
        reservationId,
        action: reservationAnalyticsActions.updateNotes,
        properties,
      });
      toastManager.add({ title: t("notes.saved"), type: "success" });
      return true;
    } catch {
      captureReservationActionFailed({
        reservationId,
        action: reservationAnalyticsActions.updateNotes,
        properties: { error_code: "notes_update_failed" },
      });
      toastManager.add({ title: t("notes.error"), type: "error" });
      return false;
    }
  };

  const dirty = notes !== initialNotes;
  const { guard, dialog: leaveGuardDialog } = useLeaveGuard(dirty && !updateNotes.isPending, {
    onSave: save,
  });
  const close = () => guard(onClose);

  return (
    <>
      <Dialog open onOpenChange={(open) => (!open && !updateNotes.isPending ? close() : null)}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("notes.title")}</DialogTitle>
            <DialogDescription id={hintId}>{t("notes.description")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <label htmlFor={fieldId} className="sr-only">
              {t("notes.title")}
            </label>
            <Textarea
              id={fieldId}
              aria-describedby={hintId}
              autoFocus
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t("notes.placeholder")}
              className="min-h-32 resize-none"
            />
          </DialogPanel>
          <DialogFooter>
            <Button data-dismiss variant="ghost" onClick={close} disabled={updateNotes.isPending}>
              {tCommon("cancel")}
            </Button>
            <Button
              data-attr="reservation-detail.notes-save"
              disabled={!dirty}
              isPending={updateNotes.isPending}
              onClick={() => void save().then((saved) => saved && onClose())}
            >
              {tCommon("save")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
      {leaveGuardDialog}
    </>
  );
};

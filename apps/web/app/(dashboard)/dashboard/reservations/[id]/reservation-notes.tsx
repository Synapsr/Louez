"use client";

import { useEffect, useState } from "react";
import { toastManager } from "@louez/ui";
import { useTranslations } from "next-intl";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@louez/ui";
import { Textarea } from "@louez/ui";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@louez/ui";

import { useLeaveGuard } from "@/hooks/use-leave-guard";
import { orpc } from "@/lib/orpc/react";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { reservationAnalyticsActions } from "@/lib/product-analytics/analytics-events";
import {
  captureReservationActionFailed,
  captureReservationActionStarted,
  captureReservationActionSucceeded,
} from "@/lib/product-analytics/reservation-analytics-client";

interface ReservationNotesProps {
  readOnly?: boolean;
  reservationId: string;
  initialNotes: string;
}

interface ReservationCustomerNotesProps {
  notes: string;
}

export function ReservationCustomerNotes({ notes }: ReservationCustomerNotesProps) {
  const t = useTranslations("dashboard.reservations");
  const trimmedNotes = notes.trim();

  if (!trimmedNotes) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("customerNotes")}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="whitespace-pre-wrap text-sm leading-6">{trimmedNotes}</p>
      </CardContent>
    </Card>
  );
}

export function ReservationNotes({
  reservationId,
  initialNotes,
  readOnly = false,
}: ReservationNotesProps) {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const [notes, setNotes] = useState(initialNotes);
  const [isLoading, setIsLoading] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const queryClient = useQueryClient();
  // A note typed and not saved would be lost by leaving the reservation.
  const { dialog: leaveGuardDialog } = useLeaveGuard(hasChanges && !readOnly);

  useEffect(() => {
    // Keep in sync with server updates unless the user has unsaved edits.
    if (!hasChanges) {
      setNotes(initialNotes);
    }
  }, [initialNotes, hasChanges]);

  const updateNotesMutation = useMutation(
    orpc.dashboard.reservations.updateNotes.mutationOptions({
      onMutate: async (input) => {
        await queryClient.cancelQueries({
          queryKey: orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
        });

        const previous = queryClient.getQueryData(
          orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
        );

        queryClient.setQueryData(
          orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
          (current: any) => (current ? { ...current, internalNotes: input.notes } : current),
        );

        return { previous };
      },
      onError: (_error, input, ctx) => {
        if (ctx?.previous) {
          queryClient.setQueryData(
            orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
            ctx.previous,
          );
        }
      },
      onSuccess: async (_result, input) => {
        setHasChanges(false);
        await invalidateReservationAll(queryClient, input.id);
      },
    }),
  );

  const handleChange = (value: string) => {
    setNotes(value);
    setHasChanges(value !== initialNotes);
  };

  const handleSave = async () => {
    captureReservationActionStarted({
      reservationId,
      action: reservationAnalyticsActions.updateNotes,
      properties: { has_notes: notes.trim().length > 0 },
    });
    setIsLoading(true);
    try {
      await updateNotesMutation.mutateAsync({ id: reservationId, notes });
      captureReservationActionSucceeded({
        reservationId,
        action: reservationAnalyticsActions.updateNotes,
        properties: { has_notes: notes.trim().length > 0 },
      });
      toastManager.add({ title: t("notes.saved"), type: "success" });
    } catch {
      captureReservationActionFailed({
        reservationId,
        action: reservationAnalyticsActions.updateNotes,
        properties: { error_code: "notes_update_failed" },
      });
      toastManager.add({ title: t("notes.error"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("notes.title")}</CardTitle>
        <CardDescription>{t("notes.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Textarea
          readOnly={readOnly}
          value={notes}
          onChange={(e) => handleChange(e.target.value)}
          placeholder={t("notes.placeholder")}
          className="min-h-[100px] resize-none"
        />
        {hasChanges && (
          <Button disabled={readOnly} onClick={handleSave} isPending={isLoading} className="w-full">
            {tCommon("save")}
          </Button>
        )}
      </CardContent>
      {leaveGuardDialog}
    </Card>
  );
}

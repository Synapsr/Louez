"use client";

import { ClipboardCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";

import type { InspectionType } from "@louez/types";
import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { RESERVATION_CATCH_UP_DAYS } from "@louez/utils";

interface InspectionPromptDialogProps {
  open: boolean;
  onClose: () => void;
  reservationId: string;
  type: InspectionType;
  /** The store refuses the change without the inspection. */
  required: boolean;
  /** Ended long ago (`isReservationCatchUp`): it may be closed without it all the same. */
  catchUp: boolean;
  onSkip: () => void;
  readOnly?: boolean;
}

/**
 * The inspection the store asks for before a pickup or a return: start it, or
 * go on without it when the store only recommends it, or when the reservation
 * ended long ago. The list and the reservation's page open the same one.
 */
export const InspectionPromptDialog = ({
  open,
  onClose,
  reservationId,
  type,
  required,
  catchUp,
  onSkip,
  readOnly = false,
}: InspectionPromptDialogProps) => {
  const t = useTranslations("dashboard.reservations.smartActions");
  const tInspection = useTranslations("dashboard.settings.inspection.smartActions");
  const tCommon = useTranslations("common");
  const isDeparture = type === "departure";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {/* Wide enough for its three buttons on one row: dismiss, skip, start. */}
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {tInspection(isDeparture ? "departureInspectionTitle" : "returnInspectionTitle")}
          </DialogTitle>
          <DialogDescription>
            {!required
              ? tInspection("inspectionRecommendedDescription")
              : catchUp
                ? tInspection("inspectionCatchUpDescription", { days: RESERVATION_CATCH_UP_DAYS })
                : tInspection("inspectionRequiredDescription")}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-l corner-l bg-muted p-xl">
            <div className="flex items-start gap-l">
              <div className="shrink-0 corner-full bg-background p-s">
                <ClipboardCheck className="size-4 text-foreground" />
              </div>
              <div>
                <p className="text-body-m font-medium">
                  {tInspection(
                    isDeparture ? "departureInspectionBenefit" : "returnInspectionBenefit",
                  )}
                </p>
                <p className="mt-xxs text-body-s text-muted-foreground">
                  {tInspection("inspectionDuration")}
                </p>
              </div>
            </div>
          </div>
        </DialogPanel>
        {/* Dismiss at the start; skipping and starting, the two ways on, at the end. */}
        <DialogFooter>
          <Button data-dismiss variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          {(!required || catchUp) && (
            <Button disabled={readOnly} variant="outline" onClick={onSkip}>
              {t("skipInspection")}
            </Button>
          )}
          {/* Closed on the way out: the page left is hidden, not unmounted, and
              would show the prompt again on the way back. */}
          <Button
            disabled={readOnly}
            render={
              <Link
                href={`/dashboard/reservations/${reservationId}/inspection/${type}`}
                onClick={onClose}
              />
            }
          >
            <ClipboardCheck data-slot="icon" />
            {tInspection("startInspection")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};

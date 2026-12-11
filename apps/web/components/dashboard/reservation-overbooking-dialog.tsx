"use client";

import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";

import { shortfallChoice, type CapacityShortfall } from "@louez/api/contracts/reservations";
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

type ReservationOverbookingDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The lines the stock, or the turnover buffer, cannot cover, as the server listed them. */
  shortfalls: CapacityShortfall[];
  /**
   * What confirming writes: a new reservation, the edit of one, or its
   * confirmation, over the stock; or its confirmation past the turnover
   * buffer, for lines that fit the stock only without it. Or a partial
   * return undone, holding again what it gave back over the stock, or past
   * the turnover buffer.
   */
  intent:
    | "create"
    | "edit"
    | "confirm"
    | "confirmPastBuffer"
    | "undoReturn"
    | "undoReturnPastBuffer";
  isPending: boolean;
  onConfirm: () => void;
};

const WORDING = {
  create: {
    title: "title",
    description: "description",
    shortfall: "shortfall",
    action: "createAnyway",
  },
  edit: {
    title: "title",
    description: "editDescription",
    shortfall: "shortfall",
    action: "saveAnyway",
  },
  confirm: {
    title: "title",
    description: "confirmDescription",
    shortfall: "shortfall",
    action: "confirmAnyway",
  },
  confirmPastBuffer: {
    title: "bufferTitle",
    description: "bufferDescription",
    shortfall: "bufferShortfall",
    action: "confirmPastBuffer",
  },
  undoReturn: {
    title: "title",
    description: "undoReturnDescription",
    shortfall: "shortfall",
    action: "undoReturnAnyway",
  },
  undoReturnPastBuffer: {
    title: "bufferTitle",
    description: "undoReturnBufferDescription",
    shortfall: "bufferShortfall",
    action: "undoReturnAnyway",
  },
} as const;

/**
 * What the dashboard shows when the server refused a reservation for lack of
 * stock, or of time between two rentals: each shortfall, and the choice to
 * go past it. The choice is kept in the reservation's history.
 */
export const ReservationOverbookingDialog = ({
  open,
  onOpenChange,
  shortfalls,
  intent,
  isPending,
  onConfirm,
}: ReservationOverbookingDialogProps) => {
  const t = useTranslations("dashboard.reservations.manualForm.overbooking");
  const tCommon = useTranslations("common");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-lg">
        <DialogHeader sky="lagon" layout="hero" heroKey={<AlertTriangle />}>
          <DialogTitle>{t(WORDING[intent].title)}</DialogTitle>
          <DialogDescription>{t(WORDING[intent].description)}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-m">
            {shortfalls.map((shortfall, index) => {
              // The combination, or what a line open on it chose (a confirmation's).
              const choice = shortfallChoice(shortfall);
              return (
                <div
                  // Two lines of one product may both be short: a confirmation's
                  // names its line; a creation's and an edit's, their position.
                  key={
                    shortfall.reservationItemId ??
                    `${shortfall.productId}:${shortfall.combinationKey || "product"}:${index}`
                  }
                  className="corner-s edge-s p-l"
                >
                  <p className="text-body-m font-medium">{shortfall.productName}</p>
                  {choice && (
                    <p className="text-muted-foreground mt-xs text-body-s">
                      {t("combination", { combination: choice })}
                    </p>
                  )}
                  <p className="text-muted-foreground mt-xs text-body-m">
                    {t(WORDING[intent].shortfall, {
                      requested: shortfall.requested,
                      available: shortfall.available,
                    })}
                  </p>
                </div>
              );
            })}
          </div>
        </DialogPanel>
        <DialogFooter variant="stacked">
          <Button type="button" variant="ghost" size="lg" onClick={() => onOpenChange(false)}>
            {tCommon("cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="xl"
            isPending={isPending}
            onClick={onConfirm}
          >
            {t(WORDING[intent].action)}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};

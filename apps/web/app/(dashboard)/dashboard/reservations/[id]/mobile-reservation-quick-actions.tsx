"use client";

import { Button } from "@louez/ui";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { ArrowDownRight, ArrowUpRight, Check, PackageMinus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { reservationAnalyticsActions } from "@/lib/product-analytics/analytics-events";
import {
  captureReservationQuickActionClicked,
  captureReservationQuickActionsViewed,
} from "@/lib/product-analytics/reservation-analytics-client";

import { getMobileReservationQuickActions } from "./util.mobile-reservation-quick-actions";

interface MobileReservationQuickActionsProps {
  reservationId: string;
  status: string;
  rentalRemaining: number;
  hasOnlinePaymentPending: boolean;
  currency: string;
  disabled: boolean;
  onRecordPayment: () => void;
  /** Given while something can come back in part: opens the partial return. */
  onPartialReturn?: () => void;
  onStatusAction: () => void;
}

export const MobileReservationQuickActions = ({
  reservationId,
  status,
  rentalRemaining,
  hasOnlinePaymentPending,
  currency,
  disabled,
  onRecordPayment,
  onPartialReturn,
  onStatusAction,
}: MobileReservationQuickActionsProps) => {
  const t = useTranslations("dashboard.reservations");
  const format = useFormatter();
  const isMobile = useIsMobile();
  const [portalRoot, setPortalRoot] = useState<HTMLElement | null>(null);
  const lastCapturedViewKey = useRef<string | null>(null);
  const actions = getMobileReservationQuickActions({
    status,
    rentalRemaining,
    hasOnlinePaymentPending,
    canReturnInPart: onPartialReturn !== undefined,
  });

  const statusAnalyticsAction =
    actions.statusAction === "pickup"
      ? reservationAnalyticsActions.markPickedUp
      : actions.statusAction === "return"
        ? reservationAnalyticsActions.confirmReturn
        : actions.statusAction === "confirm"
          ? reservationAnalyticsActions.acceptRequest
          : null;

  useEffect(() => {
    setPortalRoot(document.body);
  }, []);

  useEffect(() => {
    const viewKey = `${status}:${actions.showPaymentAction}`;
    if (!isMobile || !statusAnalyticsAction || lastCapturedViewKey.current === viewKey) return;
    lastCapturedViewKey.current = viewKey;

    captureReservationQuickActionsViewed({
      reservationId,
      reservationStatus: status,
      visibleActions: [
        ...(actions.showPaymentAction ? [reservationAnalyticsActions.recordPayment] : []),
        statusAnalyticsAction,
      ],
      properties: {
        has_payment_action: actions.showPaymentAction,
        rental_remaining: rentalRemaining,
      },
    });
  }, [
    actions.showPaymentAction,
    isMobile,
    rentalRemaining,
    reservationId,
    status,
    statusAnalyticsAction,
  ]);

  if (!portalRoot || !actions.statusAction || !statusAnalyticsAction) return null;

  const statusLabel =
    actions.statusAction === "pickup"
      ? t("actions.markPickedUp")
      : actions.statusAction === "return"
        ? t("actions.markReturned")
        : t("acceptRequest");
  const formattedRemaining = format.number(rentalRemaining, {
    style: "currency",
    currency,
  });

  const handleRecordPayment = () => {
    captureReservationQuickActionClicked({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.recordPayment,
      slot: "primary",
      properties: { rental_remaining: rentalRemaining },
    });
    onRecordPayment();
  };

  const handleStatusAction = () => {
    captureReservationQuickActionClicked({
      reservationId,
      reservationStatus: status,
      action: statusAnalyticsAction,
      slot: actions.showPaymentAction ? "secondary" : "primary",
      properties: { rental_remaining: rentalRemaining },
    });
    onStatusAction();
  };

  return createPortal(
    // Same mobile treatment as StepActions and the drawer footers: the
    // actions share the whole bar, on comfortable tap targets ending well
    // above the home indicator.
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-4 pt-2 pb-[max(calc(env(safe-area-inset-bottom,0px)+--spacing(5)),--spacing(6))] shadow-lg backdrop-blur md:hidden"
      data-testid="mobile-reservation-quick-actions"
    >
      <div className="mx-auto flex w-full max-w-xl gap-2">
        {actions.showPaymentAction && (
          <Button
            size="lg"
            className="h-12 min-w-0 flex-1 rounded-xl px-4 text-sm font-semibold"
            disabled={disabled}
            onClick={handleRecordPayment}
          >
            <span className="truncate">
              {t("payment.record")} {formattedRemaining}
            </span>
          </Button>
        )}

        {actions.showPartialReturnAction && onPartialReturn && (
          <Button
            size="lg"
            variant="outline"
            className="h-12 min-w-0 flex-1 rounded-xl px-4 text-sm font-semibold"
            disabled={disabled}
            onClick={onPartialReturn}
          >
            <PackageMinus data-slot="icon" />
            <span className="truncate">{t("partialReturn.action")}</span>
          </Button>
        )}

        <Button
          size="lg"
          className="h-12 min-w-0 flex-1 rounded-xl px-4 text-sm font-semibold"
          disabled={disabled}
          onClick={handleStatusAction}
          variant={actions.showPaymentAction ? "outline" : "default"}
        >
          {actions.statusAction === "pickup" ? (
            <ArrowUpRight data-slot="icon" />
          ) : actions.statusAction === "return" ? (
            <ArrowDownRight data-slot="icon" />
          ) : (
            <Check data-slot="icon" />
          )}
          <span className="truncate">{statusLabel}</span>
        </Button>
      </div>
    </div>,
    portalRoot,
  );
};

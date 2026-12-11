"use client";

import { Button } from "@louez/ui";
import { ActionBar, ActionBarActions } from "@louez/ui/components/action-bar";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { ArrowDownRight, ArrowUpRight, Check, ChevronUp, PackageMinus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useHideMobileTabBar } from "@/hooks/use-mobile-tab-bar-hidden";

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
  /** The deposit still to collect before the pickup; 0 once covered. */
  depositRemaining: number;
  /** "2 points avant le retrait": the action card's lines still to tick. */
  pickupPointsLeft: number;
  hasOnlinePaymentPending: boolean;
  currency: string;
  disabled: boolean;
  onRecordPayment: (kind: "rental" | "deposit", amount: number) => void;
  /** Brings the action card into view. */
  onShowPickupPoints: () => void;
  /** Given while something can come back in part: opens the partial return. */
  onPartialReturn?: () => void;
  onStatusAction: () => void;
}

export const MobileReservationQuickActions = ({
  reservationId,
  status,
  rentalRemaining,
  depositRemaining,
  pickupPointsLeft,
  hasOnlinePaymentPending,
  currency,
  disabled,
  onRecordPayment,
  onShowPickupPoints,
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
    depositRemaining,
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

  // On a phone the action bar is the useful one at the counter: it takes the
  // tab bar's place, and the page's ← leads back to the list.
  useHideMobileTabBar(actions.statusAction !== null);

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
  const { paymentAction } = actions;
  const formattedPayment =
    paymentAction &&
    format.number(paymentAction.amount, {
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
    if (paymentAction) onRecordPayment(paymentAction.kind, paymentAction.amount);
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
    // A column (the pickup hint above the buttons), translucent, phones and
    // tablets only (`md:hidden`, so `desktop` is left at its default): the
    // bar's own row and padding are overridden to keep today's measures.
    <ActionBar
      placement="fixed"
      className="z-40 block bg-background/95 px-xl pt-m pb-[max(calc(env(safe-area-inset-bottom,0px)+--spacing(5)),--spacing(6))] backdrop-blur sm:px-xl md:hidden [:root:has([data-mobile-tabbar])_&]:pb-m"
      style={{ "--action-bar-offset": "var(--dashboard-tabbar-h,0px)" } as CSSProperties}
      data-testid="mobile-reservation-quick-actions"
    >
      {actions.statusAction === "pickup" && pickupPointsLeft > 0 && (
        <button
          type="button"
          className="mx-auto flex min-h-11 w-full max-w-xl items-center gap-s corner-s text-left text-body-s font-medium text-muted-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          onClick={onShowPickupPoints}
        >
          <ChevronUp className="size-3.5 shrink-0" aria-hidden />
          {t("smartActions.pointsBeforePickup", { count: pickupPointsLeft })}
        </button>
      )}
      <ActionBarActions className="mx-auto w-full max-w-xl">
        {actions.showPaymentAction && (
          <Button
            size="lg"
            touch="lg"
            className="min-w-0 flex-1 corner-l px-xl text-body-m font-heavy"
            disabled={disabled}
            onClick={handleRecordPayment}
          >
            <span className="truncate">
              {t("payment.record")} {formattedPayment}
            </span>
          </Button>
        )}

        {actions.showPartialReturnAction && onPartialReturn && (
          <Button
            size="lg"
            touch="lg"
            variant="outline"
            className="min-w-0 flex-1 corner-l px-xl text-body-m font-heavy"
            disabled={disabled}
            onClick={onPartialReturn}
          >
            <PackageMinus data-slot="icon" />
            <span className="truncate">{t("partialReturn.action")}</span>
          </Button>
        )}

        <Button
          size="lg"
          touch="lg"
          className="min-w-0 flex-1 corner-l px-xl text-body-m font-heavy"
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
      </ActionBarActions>
    </ActionBar>,
    portalRoot,
  );
};

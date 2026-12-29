"use client";

import Link from "next/link";

import { CheckCircle, MoreHorizontal, Package, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@louez/ui";
import { isOnlinePaymentMethod, isPaymentReceipt } from "@louez/utils";

import type { StoreTargetStatus } from "@louez/api/contracts/reservations";

import type { Reservation } from "./reservations-types";

export interface ReservationRowActionHandlers {
  loadingAction: string | null;
  handleStatusChange: (
    e: React.MouseEvent,
    reservation: Reservation,
    newStatus: StoreTargetStatus,
  ) => Promise<void>;
  openRejectDialog: (e: React.MouseEvent, reservation: Reservation) => void;
}

/**
 * A row's « … » menu: its details, then the next step its status allows.
 * Cancelling is on the detail page.
 */
export const ReservationRowActions = ({
  reservation,
  href,
  loadingAction,
  handleStatusChange,
  openRejectDialog,
}: ReservationRowActionHandlers & { reservation: Reservation; href: string }) => {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const status = reservation.status ?? "pending";
  const isLoading = Boolean(loadingAction?.startsWith(reservation.id));
  // A request the customer is paying online waits for the payment to land.
  const hasPendingOnlinePayment = reservation.payments.some(
    (payment) =>
      isOnlinePaymentMethod(payment.method) &&
      payment.status === "pending" &&
      payment.type === "rental" &&
      isPaymentReceipt(payment),
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            disabled={isLoading}
            isPending={isLoading}
            aria-label={tCommon("actions")}
          />
        }
      >
        <MoreHorizontal data-slot="icon" className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem render={<Link href={href} />}>{t("viewDetails")}</DropdownMenuItem>

        {status === "pending" && !hasPendingOnlinePayment && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={(e) => handleStatusChange(e, reservation, "confirmed")}>
              <CheckCircle className="mr-m h-4 w-4" />
              {t("actions.accept")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={(e) => openRejectDialog(e, reservation)}
              className="text-destructive focus:text-destructive"
            >
              <XCircle className="mr-m h-4 w-4" />
              {t("actions.reject")}
            </DropdownMenuItem>
          </>
        )}

        {status === "pending" && hasPendingOnlinePayment && (
          <>
            <DropdownMenuSeparator />
            <div className="px-m py-s text-body-m text-muted-foreground">
              {t("paymentInProgress")}
            </div>
          </>
        )}

        {status === "confirmed" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={(e) => handleStatusChange(e, reservation, "ongoing")}>
              <Package className="mr-m h-4 w-4" />
              {t("actions.markPickedUp")}
            </DropdownMenuItem>
          </>
        )}

        {status === "ongoing" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={(e) => handleStatusChange(e, reservation, "completed")}>
              <CheckCircle className="mr-m h-4 w-4" />
              {t("actions.markReturned")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

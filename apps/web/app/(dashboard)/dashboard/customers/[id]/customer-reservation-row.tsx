"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Building2, Clock, CreditCard } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { formatCurrency, isBusinessBilling, resolveReservationBilling } from "@louez/utils";

import { ReservationStatusBadge } from "@/components/dashboard/reservation-status-badge";
import { TestBadge } from "@/components/dashboard/test-reservation/test-badge";
import { formatStoreDateRange } from "@/lib/utils/store-date";

import { PaymentStatusBadge } from "../../reservations/[id]/payment-status-badge";
import type { CustomerDetail, CustomerHistoryReservation } from "./customer-detail.types";
import { isReservationOwing } from "./util.customer-stats";

interface CustomerReservationRowProps {
  reservation: CustomerHistoryReservation;
  customer: CustomerDetail;
  currency: string;
  timezone: string | null | undefined;
  formatLocale: string;
  readOnly: boolean;
  onOpenReservation?: (reservation: CustomerHistoryReservation) => void;
  getReservationHref?: (reservation: CustomerHistoryReservation) => string;
}

/**
 * One reservation of the history, the whole row opening it: number, period,
 * products and the company billed on the left; status and amount on the
 * right. While it waits for money, the reservation page's payment badges.
 */
export const CustomerReservationRow = ({
  reservation,
  customer,
  currency,
  timezone,
  formatLocale,
  readOnly,
  onOpenReservation,
  getReservationHref,
}: CustomerReservationRowProps) => {
  const t = useTranslations("dashboard.customers");
  const tReservations = useTranslations("dashboard.reservations");
  const tForm = useTranslations("dashboard.reservations.manualForm");
  const router = useRouter();

  const billing = resolveReservationBilling(reservation, customer);
  const opensInPlace = readOnly || Boolean(onOpenReservation);
  const href =
    getReservationHref?.(reservation) ??
    (readOnly ? "#" : `/dashboard/reservations/${reservation.id}`);
  const balance = isReservationOwing(reservation) ? reservation.balance : null;

  return (
    <li
      className="hover:bg-muted/50 -mx-m grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] gap-x-l gap-y-s corner-m px-m py-l transition-colors"
      onClick={() => {
        if (opensInPlace) onOpenReservation?.(reservation);
        else router.push(href);
      }}
    >
      <div className="min-w-0 space-y-xs">
        <div className="flex flex-wrap items-baseline gap-x-m">
          <Link
            href={href}
            prefetch={opensInPlace ? false : undefined}
            data-customer-reservation={reservation.id}
            data-customer-reservation-status={reservation.status}
            onClick={(event) => {
              event.stopPropagation();
              if (opensInPlace) {
                event.preventDefault();
                onOpenReservation?.(reservation);
              }
            }}
            className="corner-s font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            #{reservation.number}
          </Link>
          <span className="text-muted-foreground text-body-m">
            {formatStoreDateRange(
              reservation.startDate,
              reservation.endDate,
              timezone,
              formatLocale,
            )}
          </span>
        </div>
        <p className="text-muted-foreground text-body-m">
          {reservation.items.map((item, index) => (
            <span key={item.id}>
              {index > 0 && ", "}
              {item.isCustomItem
                ? (item.productSnapshot?.name ?? t("deletedProduct"))
                : (item.product?.name ?? t("deletedProduct"))}
              {item.quantity > 1 && ` (x${item.quantity})`}
              {item.isCustomItem && (
                <Badge variant="secondary" size="xs" className="ml-s align-middle">
                  {tForm("customItem.badge")}
                </Badge>
              )}
            </span>
          ))}
        </p>
        {isBusinessBilling(billing) && (
          <p className="flex items-center gap-s text-body-m">
            <Building2 className="text-muted-foreground size-3.5 shrink-0" />
            {billing.companyName}
          </p>
        )}
      </div>
      <div className="flex flex-col items-end gap-s">
        <div className="flex items-center gap-xs">
          <ReservationStatusBadge status={reservation.status} />
          <TestBadge reservationId={reservation.id} />
        </div>
        <span className="text-body-m font-medium tabular-nums">
          {formatCurrency(parseFloat(reservation.totalAmount), currency, formatLocale)}
        </span>
      </div>
      {balance && (
        <div className="col-span-2 space-y-xs">
          <PaymentStatusBadge
            rentalAmount={balance.rentalAmount}
            rentalPaid={balance.rentalPaid}
            depositAmount={balance.depositAmount}
            depositCollected={balance.depositCollected}
            depositReturned={balance.depositReturned}
            depositStillToReturn={balance.depositStillToReturn}
            depositAuthorized={balance.depositAuthorized}
            lateFeeDue={balance.lateFeeDue}
            status={reservation.status}
            currency={currency}
          />
          {balance.rentalPaid > 0 && balance.rentalRemaining > 0 && (
            <p className="flex items-center gap-s text-body-s text-warning-ink">
              <CreditCard className="size-3 shrink-0" />
              {tReservations("smartActions.paymentIncomplete", {
                remaining: formatCurrency(balance.rentalRemaining, currency, formatLocale),
              })}
            </p>
          )}
          {(balance.lateFeeDue ?? 0) > 0 && (
            <p className="flex items-center gap-s text-body-s text-warning-ink">
              <Clock className="size-3 shrink-0" />
              {tReservations("lateFee.remaining", {
                amount: formatCurrency(balance.lateFeeDue ?? 0, currency, formatLocale),
              })}
            </p>
          )}
        </div>
      )}
    </li>
  );
};

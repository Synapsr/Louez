"use client";

import Link from "next/link";

import { Phone } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, TableCell } from "@louez/ui";
import { formatCurrency } from "@louez/utils";

import { ReservationStatusBadge } from "@/components/dashboard/reservation-status-badge";
import { TestBadge } from "@/components/dashboard/test-reservation/test-badge";
import { useFormatLocale } from "@/hooks/use-format-locale";

import {
  ReservationRowActions,
  type ReservationRowActionHandlers,
} from "./reservation-row-actions";
import { ReservationTableDate } from "./reservation-table-date";
import { ReservationTableItems } from "./reservation-table-items";
import { ReservationTablePayment } from "./reservation-table-payment";
import type { Reservation } from "./reservations-types";
import type { TodayOperation } from "./reservations-utils";

interface ReservationTableCellProps {
  /** A column of `reservationTableColumns`. */
  columnId: string;
  reservation: Reservation;
  href: string;
  /** The store's, resolved. */
  timezone: string;
  now: Date;
  /** On the "today" list: whether the row leaves or comes back today. */
  todayOperation: TodayOperation | null;
  actions: ReservationRowActionHandlers;
}

/** One cell of the reservation table, by its column. */
export const ReservationTableCell = ({
  columnId,
  reservation,
  href,
  timezone,
  now,
  todayOperation,
  actions,
}: ReservationTableCellProps) => {
  const t = useTranslations("dashboard.reservations");
  const { intl: formatLocale } = useFormatLocale();

  switch (columnId) {
    case "number":
      return (
        <TableCell className="font-data text-body-m font-medium">
          <div className="flex flex-col items-start gap-xs">
            <Link href={href} className="hover:underline" onClick={(e) => e.stopPropagation()}>
              #{reservation.number}
            </Link>
            {reservation.source === "marketplace" && (
              <Badge variant="tertiary" size="xs" className="font-body">
                {t("sourceMarketplace")}
              </Badge>
            )}
            {reservation.source === "phone" && (
              <Badge variant="tertiary" size="xs" className="font-body">
                <Phone />
                {t("sourcePhone")}
              </Badge>
            )}
          </div>
        </TableCell>
      );
    case "customer":
      // A long name goes onto two lines.
      return (
        <TableCell className="whitespace-normal">
          {reservation.customer?.firstName} {reservation.customer?.lastName}
        </TableCell>
      );
    case "status":
      return (
        <TableCell>
          <div className="flex items-center gap-xs">
            <ReservationStatusBadge status={reservation.status ?? "pending"} />
            <TestBadge reservationId={reservation.id} />
          </div>
        </TableCell>
      );
    case "startDate":
    case "endDate":
      return (
        <TableCell className="text-body-m">
          <ReservationTableDate
            date={columnId === "startDate" ? reservation.startDate : reservation.endDate}
            timezone={timezone}
            now={now}
            operation={
              todayOperation === (columnId === "startDate" ? "departure" : "return")
                ? todayOperation
                : null
            }
          />
        </TableCell>
      );
    case "amount":
      return (
        <TableCell className="text-right font-medium tabular-nums">
          {formatCurrency(parseFloat(reservation.totalAmount), reservation.currency, formatLocale)}
        </TableCell>
      );
    case "paymentStatus":
      return (
        <TableCell>
          <ReservationTablePayment reservation={reservation} />
        </TableCell>
      );
    case "items":
      return (
        <TableCell>
          <ReservationTableItems items={reservation.items} />
        </TableCell>
      );
    case "actions":
      return (
        <TableCell onClick={(e) => e.stopPropagation()}>
          <ReservationRowActions reservation={reservation} href={href} {...actions} />
        </TableCell>
      );
    default:
      return null;
  }
};

"use client";

import { useFormatter, useTranslations } from "next-intl";

import { cn, formatCurrency } from "@louez/utils";

import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";
import { getReservationDetailHref } from "@/lib/product-analytics/reservation-analytics";

import type { PendingHomeReservation } from "./home-types";
import { ProductPhoto } from "./product-photo";

const URGENCY_TONE = {
  past: "text-muted-foreground",
  today: "text-badge-failed-foreground",
  tomorrow: "text-badge-failed-foreground",
  soon: "text-badge-warning-foreground",
} as const;

interface PendingListItemProps {
  reservation: PendingHomeReservation;
  timeZone: string;
  /** Server-side "now", so the relative times match the rendered markup. */
  now: Date;
}

/**
 * One request waiting for an answer, built to stay readable in a narrow
 * card: who, in full, and how much on the first line; when, and how soon it
 * starts — or when it was asked, if nothing presses — on the second. The
 * photo of the first product says what before a word is read.
 */
export const PendingListItem = ({ reservation, timeZone, now }: PendingListItemProps) => {
  const t = useTranslations("dashboard.home.pending");
  const format = useFormatter();
  const { urgency } = reservation;
  const photo = reservation.items.find((item) => item.product?.images?.[0])?.product?.images?.[0];

  return (
    <DashboardListRow
      href={getReservationDetailHref(reservation.id, "home_pending")}
      leading={
        <ProductPhoto src={photo} sizes="40px" className="size-10 shrink-0 rounded-[10px]" />
      }
      title={
        <span className="truncate font-semibold">
          {reservation.customer.firstName} {reservation.customer.lastName}
        </span>
      }
      subtitle={
        <>
          <span className="shrink-0">
            {format.dateTimeRange(reservation.startDate, reservation.endDate, {
              day: "numeric",
              month: "short",
              timeZone,
            })}
          </span>
          <span aria-hidden className="text-muted-foreground/60">
            ·
          </span>
          {urgency ? (
            <span className={cn("truncate font-semibold", URGENCY_TONE[urgency.kind])}>
              {urgency.kind === "soon"
                ? t("urgency.soon", { count: urgency.days })
                : t(`urgency.${urgency.kind}`)}
            </span>
          ) : (
            <span className="truncate">
              {t("requested", { relative: format.relativeTime(reservation.createdAt, now) })}
            </span>
          )}
        </>
      }
      meta={formatCurrency(parseFloat(reservation.totalAmount))}
    />
  );
};

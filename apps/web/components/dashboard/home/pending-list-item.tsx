"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { cn } from "@louez/utils";

import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";
import { useFormatMoney } from "@/hooks/use-format-money";
import { getReservationDetailHref } from "@/lib/product-analytics/reservation-analytics";

import type { PendingHomeReservation } from "./home-types";
import { ProductPhoto } from "./product-photo";

const URGENCY_TONE = {
  past: "text-muted-foreground",
  today: "text-reservation-rejected-text",
  tomorrow: "text-reservation-rejected-text",
  soon: "text-warning-ink",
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
 * photo of the first product says what before a word is read. On a phone the
 * number gives its room to the name, and how soon goes under the dates
 * instead of being cut off beside them.
 */
export const PendingListItem = ({ reservation, timeZone, now }: PendingListItemProps) => {
  const t = useTranslations("dashboard.home.pending");
  const format = useFormatter();
  const formatMoney = useFormatMoney();
  const { urgency } = reservation;
  const photo = reservation.items.find((item) => item.product?.images?.[0])?.product?.images?.[0];

  return (
    <DashboardListRow
      href={getReservationDetailHref(reservation.id, "home_pending")}
      // The home card pads 12px and the list bleeds 8 of them: 8px inside
      // keeps the text on the title's edge (a list row takes 12 on wide screens).
      className="sm:px-m"
      leading={<ProductPhoto src={photo} sizes="54px" className="h-10 w-auto shrink-0 corner-l" />}
      title={
        <>
          <span className="truncate font-heavy">
            {reservation.customer.firstName} {reservation.customer.lastName}
          </span>
          <Badge variant="tertiary" size="xs" className="shrink-0 font-mono max-sm:hidden">
            #{reservation.number}
          </Badge>
        </>
      }
      subtitle={
        <span className="flex min-w-0 flex-1 items-center gap-s max-sm:flex-wrap max-sm:gap-y-xxs">
          {/* A range across two years is long: on a phone it wraps instead of running under the amount. */}
          <span className="shrink-0 max-sm:min-w-0 max-sm:shrink">
            {format.dateTimeRange(reservation.startDate, reservation.endDate, {
              day: "numeric",
              month: "short",
              timeZone,
            })}
          </span>
          <span aria-hidden className="text-muted-foreground/60 max-sm:hidden">
            ·
          </span>
          {urgency ? (
            <span
              className={cn("truncate font-heavy max-sm:basis-full", URGENCY_TONE[urgency.kind])}
            >
              {urgency.kind === "soon"
                ? t("urgency.soon", { count: urgency.days })
                : t(`urgency.${urgency.kind}`)}
            </span>
          ) : (
            <span className="truncate max-sm:basis-full">
              {t("requested", { relative: format.relativeTime(reservation.createdAt, now) })}
            </span>
          )}
        </span>
      }
      // The amount in the currency frozen on the reservation (older rows: the
      // store's), in the reader's format, as prod did.
      meta={formatMoney(parseFloat(reservation.totalAmount), {
        currency: reservation.currency ?? undefined,
      })}
    />
  );
};

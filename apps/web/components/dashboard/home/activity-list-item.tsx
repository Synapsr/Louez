"use client";

import type { ReactNode } from "react";

import { format } from "date-fns";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { ClockSolidIcon, ProductSolidIcon } from "@louez/ui/icons";
import { cn, formatCurrency } from "@louez/utils";

import {
  DASHBOARD_ACCENT_SURFACE,
  type DashboardAccent,
} from "@/components/dashboard/shared/dashboard-accent";
import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";
import {
  getReservationDetailHref,
  type ReservationAnalyticsSource,
} from "@/lib/product-analytics/reservation-analytics";
import type { HomeReservation } from "./home-types";
import { getCustomerInitials, summarizeProducts } from "./home-utils";

interface ActivityListItemProps {
  reservation: HomeReservation;
  /** Colours the avatar so a row always matches the section it belongs to. */
  accent: DashboardAccent;
  /** Show the rental period instead of the product names. */
  showPeriod?: boolean;
  showAmount?: boolean;
  /** Extra marker after the number, e.g. how close a request's start is. */
  badge?: ReactNode;
  /** Replaces the period / products line. */
  subtitle?: ReactNode;
  source: ReservationAnalyticsSource;
  onSelect?: () => void;
}

export const ActivityListItem = ({
  reservation,
  accent,
  showPeriod = false,
  showAmount = false,
  badge,
  subtitle,
  source,
  onSelect,
}: ActivityListItemProps) => {
  const t = useTranslations("dashboard.home");
  const { names, remainingCount } = summarizeProducts(reservation);

  return (
    <DashboardListRow
      href={getReservationDetailHref(reservation.id, source)}
      onSelect={onSelect}
      leading={
        <span
          aria-hidden="true"
          className={cn(
            "flex size-9 shrink-0 items-center justify-center",
            "corner-full",
            "text-body-s font-heavy",
            DASHBOARD_ACCENT_SURFACE[accent],
          )}
        >
          {getCustomerInitials(reservation)}
        </span>
      }
      title={
        <>
          <span className="truncate font-medium">
            {reservation.customer.firstName} {reservation.customer.lastName}
          </span>
          <Badge variant="secondary" size="sm" className="shrink-0 font-data">
            #{reservation.number}
          </Badge>
          {reservation.isOverdue && (
            <Badge variant="warning" size="sm" className="shrink-0">
              {t("activity.overdue")}
            </Badge>
          )}
          {badge}
        </>
      }
      subtitle={
        subtitle ??
        (showPeriod ? (
          <>
            <ClockSolidIcon className="size-3.5 shrink-0" />
            <span className="truncate">
              {format(reservation.startDate, "dd/MM")} — {format(reservation.endDate, "dd/MM")}
            </span>
          </>
        ) : (
          <>
            <ProductSolidIcon className="size-3.5 shrink-0" />
            <span className="truncate">
              {names.join(", ")}
              {remainingCount > 0 && (
                <span className="text-muted-foreground"> +{remainingCount}</span>
              )}
            </span>
          </>
        ))
      }
      meta={showAmount ? formatCurrency(parseFloat(reservation.totalAmount)) : undefined}
    />
  );
};

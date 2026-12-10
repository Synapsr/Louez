"use client";

import { format } from "date-fns";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { ClockSolidIcon, ProductSolidIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import {
  DASHBOARD_ACCENT_SURFACE,
  type DashboardAccent,
} from "@/components/dashboard/shared/dashboard-accent";
import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";
import { useFormatMoney } from "@/hooks/use-format-money";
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
  /** Say whether the reservation is prepared for pickup. */
  showPreparation?: boolean;
  source: ReservationAnalyticsSource;
  onSelect?: () => void;
}

export const ActivityListItem = ({
  reservation,
  accent,
  showPeriod = false,
  showAmount = false,
  showPreparation = false,
  source,
  onSelect,
}: ActivityListItemProps) => {
  const t = useTranslations("dashboard.home");
  const formatMoney = useFormatMoney();
  const { names, remainingCount } = summarizeProducts(reservation);

  return (
    <DashboardListRow
      href={getReservationDetailHref(reservation.id, source)}
      onSelect={onSelect}
      leading={
        <span
          aria-hidden="true"
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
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
          <Badge variant="expired" size="sm" className="shrink-0 font-mono">
            #{reservation.number}
          </Badge>
          {reservation.isOverdue && (
            <Badge variant="warning" size="sm" className="shrink-0">
              {t("activity.overdue")}
            </Badge>
          )}
          {showPreparation && (
            <Badge
              variant={reservation.preparedAt ? "success" : "outline"}
              size="sm"
              className="shrink-0"
            >
              {reservation.preparedAt ? t("activity.prepared") : t("activity.notPrepared")}
            </Badge>
          )}
        </>
      }
      subtitle={
        showPeriod ? (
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
                <span className="text-muted-foreground/60"> +{remainingCount}</span>
              )}
            </span>
          </>
        )
      }
      meta={
        showAmount
          ? formatMoney(parseFloat(reservation.totalAmount), {
              currency: reservation.currency ?? undefined,
            })
          : undefined
      }
    />
  );
};

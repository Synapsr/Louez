"use client";

import type { ReactNode } from "react";

import { PackageCheck, PackageOpen } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { ClockSolidIcon, ProductSolidIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import {
  DASHBOARD_ACCENT_SURFACE,
  type DashboardAccent,
} from "@/components/dashboard/shared/dashboard-accent";
import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";
import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useFormatMoney } from "@/hooks/use-format-money";
import {
  getReservationDetailHref,
  type ReservationAnalyticsSource,
} from "@/lib/product-analytics/reservation-analytics";
import { formatStoreDate } from "@/lib/utils/store-date";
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
  badge,
  subtitle,
  showPreparation = false,
  source,
  onSelect,
}: ActivityListItemProps) => {
  const t = useTranslations("dashboard.home");
  const formatMoney = useFormatMoney();
  const timezone = useStoreTimezone();
  const { intl: formatLocale } = useFormatLocale();
  const day = (date: Date) => formatStoreDate(date, timezone, "COMPACT_DATE", formatLocale);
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
          {showPreparation && (
            <Badge variant="secondary" size="sm" className="shrink-0">
              {reservation.preparedAt ? <PackageCheck aria-hidden /> : <PackageOpen aria-hidden />}
              {reservation.preparedAt ? t("activity.prepared") : t("activity.notPrepared")}
            </Badge>
          )}
        </>
      }
      subtitle={
        subtitle ??
        (showPeriod ? (
          <>
            <ClockSolidIcon className="size-3.5 shrink-0" />
            <span className="truncate">
              {day(reservation.startDate)} — {day(reservation.endDate)}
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

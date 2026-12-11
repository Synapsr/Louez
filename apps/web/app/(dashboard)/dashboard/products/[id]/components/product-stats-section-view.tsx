"use client";

import { useTranslations } from "next-intl";

import { BarChart3, Boxes, CalendarRange, Euro } from "lucide-react";

import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { formatCurrency } from "@louez/utils";
import type { StockKind } from "@louez/types";

import { DashboardStatCard } from "@/components/dashboard/shared/dashboard-stat-card";
import { DashboardTrendBadge } from "@/components/dashboard/shared/dashboard-trend-badge";

import type {
  ProductInventoryDetail,
  ProductReservationStatus,
  ProductRevenueStats,
  ProductUtilizationRate,
} from "../queries";
import { getTrackedStock } from "./util.product-stock";

export interface ProductStatsSectionProps {
  revenueStats: ProductRevenueStats;
  reservationCounts: Record<ProductReservationStatus, number>;
  utilization: ProductUtilizationRate | null;
  inventoryDetail: ProductInventoryDetail;
  stockKind: StockKind;
  currency: string;
  /**
   * `tiles`: four cards (the landing demo). `line`: one reading line in the
   * product's header — label, figure, its detail — so the page's tabs start
   * high and the planning fits the screen; two by two on a phone.
   */
  layout?: "tiles" | "line";
}

export const ProductStatsSectionView = ({
  revenueStats,
  reservationCounts,
  utilization,
  inventoryDetail,
  stockKind,
  currency,
  layout = "tiles",
}: ProductStatsSectionProps) => {
  const t = useTranslations("dashboard.products.detail.stats");

  const upcomingCount =
    reservationCounts.pending + reservationCounts.confirmed + reservationCounts.ongoing;

  // Tracked units: those in service today out of the fleet.
  const trackedStock =
    stockKind !== "untracked" && inventoryDetail.mode === "tracked"
      ? getTrackedStock(inventoryDetail.units, new Date())
      : null;
  const stockValue =
    stockKind === "untracked"
      ? t("notTracked")
      : inventoryDetail.mode === "simple"
        ? inventoryDetail.effectiveQuantity
        : `${trackedStock?.inService ?? 0}/${trackedStock?.total ?? 0}`;

  // Compared only with something: no « – 0 % » for a product that had no
  // revenue in the previous 30 days.
  const revenueTrend =
    revenueStats.previous30DaysRevenue > 0
      ? { value: revenueStats.revenueGrowth, label: t("vsPrevious30Days") }
      : undefined;

  if (layout === "line") {
    const figures = [
      {
        key: "revenue",
        label: t("revenue"),
        value: formatCurrency(revenueStats.allTimeRevenue, currency),
        detail: revenueTrend ? (
          <span className="inline-flex flex-wrap items-center gap-x-s gap-y-xs">
            <DashboardTrendBadge trend={revenueTrend.value} />
            {revenueTrend.label && (
              <span className="text-muted-foreground text-body-s">{revenueTrend.label}</span>
            )}
          </span>
        ) : null,
      },
      {
        key: "reservations",
        label: t("reservations"),
        value: revenueStats.reservationCount,
        detail: t("reservationsSubtitle", {
          upcoming: upcomingCount,
          completed: reservationCounts.completed,
        }),
      },
      {
        key: "utilization",
        label: t("utilization"),
        value: utilization ? `${Math.round(utilization.rate * 100)}%` : t("notApplicable"),
        detail: utilization ? t("utilizationSubtitle") : t("notTrackedSubtitle"),
      },
      {
        key: "stock",
        label: t("stock"),
        value: stockValue,
        detail: trackedStock ? t("unitsInService") : null,
      },
    ];

    return (
      // Once the header's cell (`@container/figures`) holds four columns of
      // the widest label (~35rem), columns of one width (the widest figure's)
      // with a rule between them: the four read as one row, whatever their
      // lengths. Narrower (a phone, a tablet with the sidebar open), two by two.
      <DescriptionList
        layout="grid"
        className="grid-cols-2 @min-[35rem]/figures:inline-grid @min-[35rem]/figures:auto-cols-fr @min-[35rem]/figures:grid-flow-col @min-[35rem]/figures:grid-cols-none @min-[35rem]/figures:gap-x-zero"
      >
        {figures.map((figure) => (
          <DescriptionItem
            key={figure.key}
            className="min-w-0 @min-[35rem]/figures:edge-l-s @min-[35rem]/figures:px-xxl @min-[35rem]/figures:first:edge-l-none @min-[35rem]/figures:first:ps-zero"
          >
            <DescriptionTerm className="text-body-s whitespace-nowrap">{figure.label}</DescriptionTerm>
            <DescriptionDetails className="flex flex-wrap items-baseline gap-x-s gap-y-xxs">
              <span className="text-body-l font-heavy tabular-nums">{figure.value}</span>
              {figure.detail ? (
                <span className="text-muted-foreground text-body-s">{figure.detail}</span>
              ) : null}
            </DescriptionDetails>
          </DescriptionItem>
        ))}
      </DescriptionList>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-l sm:gap-xl lg:grid-cols-4">
      <DashboardStatCard
        title={t("revenue")}
        value={formatCurrency(revenueStats.allTimeRevenue, currency)}
        icon={Euro}
        trend={revenueTrend?.value}
        subtitle={revenueTrend?.label}
      />
      <DashboardStatCard
        title={t("reservations")}
        value={revenueStats.reservationCount}
        subtitle={t("reservationsSubtitle", {
          upcoming: upcomingCount,
          completed: reservationCounts.completed,
        })}
        icon={CalendarRange}
      />
      <DashboardStatCard
        title={t("utilization")}
        value={utilization ? `${Math.round(utilization.rate * 100)}%` : t("notApplicable")}
        subtitle={utilization ? t("utilizationSubtitle") : t("notTrackedSubtitle")}
        icon={BarChart3}
      />
      <DashboardStatCard
        title={t("stock")}
        value={stockValue}
        subtitle={trackedStock ? t("unitsInService") : undefined}
        icon={Boxes}
      />
    </div>
  );
};

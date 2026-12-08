"use client";

import { useTranslations } from "next-intl";

import { BarChart3, Boxes, CalendarRange, Euro } from "lucide-react";

import { formatCurrency } from "@louez/utils";
import type { StockKind } from "@louez/types";

import type {
  ProductInventoryDetail,
  ProductReservationStatus,
  ProductRevenueStats,
  ProductUtilizationRate,
} from "../queries";
import { ProductStatCard, TrendPill } from "./product-stat-card";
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
        detail: revenueTrend ? <TrendPill {...revenueTrend} /> : null,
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
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @min-[35rem]/figures:inline-grid @min-[35rem]/figures:auto-cols-fr @min-[35rem]/figures:grid-flow-col @min-[35rem]/figures:grid-cols-none @min-[35rem]/figures:gap-x-0">
        {figures.map((figure) => (
          <div
            key={figure.key}
            className="min-w-0 @min-[35rem]/figures:border-l @min-[35rem]/figures:px-5 @min-[35rem]/figures:first:border-l-0 @min-[35rem]/figures:first:ps-0"
          >
            <dt className="text-muted-foreground text-xs whitespace-nowrap">{figure.label}</dt>
            <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span className="text-base font-bold tabular-nums">{figure.value}</span>
              {figure.detail ? (
                <span className="text-muted-foreground text-xs">{figure.detail}</span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <ProductStatCard
        title={t("revenue")}
        value={formatCurrency(revenueStats.allTimeRevenue, currency)}
        icon={Euro}
        trend={revenueTrend}
      />
      <ProductStatCard
        title={t("reservations")}
        value={revenueStats.reservationCount}
        subtitle={t("reservationsSubtitle", {
          upcoming: upcomingCount,
          completed: reservationCounts.completed,
        })}
        icon={CalendarRange}
      />
      <ProductStatCard
        title={t("utilization")}
        value={utilization ? `${Math.round(utilization.rate * 100)}%` : t("notApplicable")}
        subtitle={utilization ? t("utilizationSubtitle") : t("notTrackedSubtitle")}
        icon={BarChart3}
      />
      <ProductStatCard
        title={t("stock")}
        value={stockValue}
        subtitle={trackedStock ? t("unitsInService") : undefined}
        icon={Boxes}
      />
    </div>
  );
};

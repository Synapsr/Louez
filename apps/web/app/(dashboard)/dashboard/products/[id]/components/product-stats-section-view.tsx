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
import { ProductStatCard } from "./product-stat-card";
import { getTrackedStock } from "./util.product-stock";

export interface ProductStatsSectionProps {
  revenueStats: ProductRevenueStats;
  reservationCounts: Record<ProductReservationStatus, number>;
  utilization: ProductUtilizationRate | null;
  inventoryDetail: ProductInventoryDetail;
  stockKind: StockKind;
  currency: string;
}

export const ProductStatsSectionView = ({
  revenueStats,
  reservationCounts,
  utilization,
  inventoryDetail,
  stockKind,
  currency,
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

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <ProductStatCard
        title={t("revenue")}
        value={formatCurrency(revenueStats.allTimeRevenue, currency)}
        icon={Euro}
        // Compared only with something: no « – 0 % » for a product that had no
        // revenue in the previous 30 days.
        trend={
          revenueStats.previous30DaysRevenue > 0
            ? { value: revenueStats.revenueGrowth, label: t("vsPrevious30Days") }
            : undefined
        }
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

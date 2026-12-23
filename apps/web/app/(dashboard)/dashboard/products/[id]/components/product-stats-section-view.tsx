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
import { MonthSparkline } from "@/components/dashboard/home/month-sparkline";
import { useFormatLocale } from "@/hooks/use-format-locale";

import type {
  ProductFigureSeries,
  ProductInventoryDetail,
  ProductReservationStatus,
  ProductRevenueStats,
  ProductUtilizationRate,
} from "../queries";
import { FigureMeter, FigureUnits, FigureWeekBars } from "./product-figure-charts";
import { getTrackedStock } from "./util.product-stock";

export interface ProductStatsSectionProps {
  revenueStats: ProductRevenueStats;
  reservationCounts: Record<ProductReservationStatus, number>;
  utilization: ProductUtilizationRate | null;
  inventoryDetail: ProductInventoryDetail;
  stockKind: StockKind;
  currency: string;
  /**
   * `tiles`: four cards (the landing demo). `line`: the product's header
   * figures across the page's width — label, figure, its detail, a small
   * chart of it — so the page's tabs start high; two by two when narrower.
   */
  layout?: "tiles" | "line";
  /** `line` only: the series behind each figure's small chart. */
  series?: ProductFigureSeries;
}

export const ProductStatsSectionView = ({
  revenueStats,
  reservationCounts,
  utilization,
  inventoryDetail,
  stockKind,
  currency,
  layout = "tiles",
  series,
}: ProductStatsSectionProps) => {
  const { intl: formatLocale } = useFormatLocale();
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
    const utilizationPercent = utilization ? `${Math.round(utilization.rate * 100)}%` : null;
    // The stock the chart counts: the fleet in service for tracked units,
    // the shelf otherwise.
    const stockTotal =
      stockKind === "untracked"
        ? 0
        : inventoryDetail.mode === "simple"
          ? inventoryDetail.effectiveQuantity
          : (trackedStock?.total ?? 0);
    const stockDown = trackedStock ? trackedStock.total - trackedStock.inService : 0;
    const outNow = Math.min(series?.outNow ?? 0, Math.max(0, stockTotal - stockDown));

    const figures = [
      {
        key: "revenue",
        label: t("revenue"),
        value: formatCurrency(revenueStats.allTimeRevenue, currency, formatLocale),
        detail: revenueTrend ? (
          <span className="inline-flex flex-wrap items-center gap-x-s gap-y-xs">
            <DashboardTrendBadge trend={revenueTrend.value} />
            {revenueTrend.label && (
              <span className="text-muted-foreground text-body-s">{revenueTrend.label}</span>
            )}
          </span>
        ) : null,
        chart: series ? (
          <span
            role="img"
            aria-label={t("chartRevenue", {
              amount: formatCurrency(revenueStats.last30DaysRevenue, currency, formatLocale),
            })}
            title={t("chartRevenue", {
              amount: formatCurrency(revenueStats.last30DaysRevenue, currency, formatLocale),
            })}
            className="flex"
          >
            <MonthSparkline
              series={series.revenue30Days}
              ciel="ambre"
              className="h-[30px] w-[84px]"
            />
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
        chart: series ? (
          <FigureWeekBars
            values={series.reservationsPerWeek}
            ciel="lagon"
            label={t("chartReservations", {
              count: series.reservationsPerWeek.at(-1) ?? 0,
            })}
          />
        ) : null,
      },
      {
        key: "utilization",
        label: t("utilization"),
        value: utilizationPercent ?? t("notApplicable"),
        detail: utilization ? t("utilizationSubtitle") : t("notTrackedSubtitle"),
        chart:
          series && utilization ? (
            <FigureMeter
              rate={utilization.rate}
              ciel="violet"
              label={`${utilizationPercent} · ${t("utilizationSubtitle")}`}
            />
          ) : null,
      },
      {
        key: "stock",
        label: t("stock"),
        value: stockValue,
        detail: trackedStock ? t("unitsInService") : null,
        chart:
          series && stockTotal > 0 ? (
            <FigureUnits
              total={stockTotal}
              out={outNow}
              unavailable={stockDown}
              ciel="jade"
              label={t("chartStock", { out: outNow, total: stockTotal })}
            />
          ) : null,
      },
    ];

    return (
      // The header's whole width (`@container/figures`). Once it holds four
      // cells with a chart beside each figure (~56rem), four columns of one
      // width with a rule between them; narrower, two by two. In a cell the
      // figure reads first, its detail under it (wrapping if it must), the
      // chart at the far end, level with the bottom; on a phone, where a cell
      // cannot hold both, every chart goes under its figure.
      <DescriptionList
        layout="grid"
        className="grid-cols-2 gap-x-xxl gap-y-xl @min-[56rem]/figures:grid-cols-4 @min-[56rem]/figures:gap-x-zero"
      >
        {figures.map((figure) => (
          <DescriptionItem
            key={figure.key}
            className="min-w-0 @min-[56rem]/figures:edge-l-s @min-[56rem]/figures:px-xxl @min-[56rem]/figures:first:edge-l-none @min-[56rem]/figures:first:ps-zero @min-[56rem]/figures:last:pe-zero"
          >
            <DescriptionTerm className="text-body-s whitespace-nowrap">
              {figure.label}
            </DescriptionTerm>
            <DescriptionDetails className="flex flex-col items-start gap-s @min-[34rem]/figures:flex-row @min-[34rem]/figures:items-end @min-[34rem]/figures:justify-between @min-[34rem]/figures:gap-l">
              <span className="flex min-w-0 flex-col gap-xxs">
                <span className="text-body-l font-heavy tabular-nums">{figure.value}</span>
                {figure.detail ? (
                  <span className="text-muted-foreground text-body-s">{figure.detail}</span>
                ) : null}
              </span>
              {figure.chart}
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
        value={formatCurrency(revenueStats.allTimeRevenue, currency, formatLocale)}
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

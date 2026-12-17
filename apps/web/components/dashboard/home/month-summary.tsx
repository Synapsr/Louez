"use client";

import Link from "next/link";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import { Stat, StatLabel, StatMeta, StatValue } from "@louez/ui/components/stat";
import { cn } from "@louez/utils";

import { DashboardTrendBadge } from "@/components/dashboard/shared/dashboard-trend-badge";
import { useFormatMoney } from "@/hooks/use-format-money";
import type { Ciel } from "@/lib/matieres/ciels";

import type { StoreMetrics } from "./home-types";
import { calculateGrowth } from "./home-utils";
import { MonthSparkline } from "./month-sparkline";

/**
 * The month beside the greeting: « Ce mois-ci » as a section title, then three
 * figures, what came in and its trend, the reservations and the new
 * customers, this month only. The trend compares with the same stretch of
 * last month, so the 10th is never measured against a full month; it stays
 * grey, up or down, since it asks for nothing. Each figure has a small line in
 * its own sky's hue (the money's Ambre, the rentals' Lagon, Violet for
 * the people): its running total day by day since the 1st, ending on the
 * figure itself (metrics.monthSeries). The whole group is the way to the analytics:
 * one hover surface that bleeds into the margin, so the figures keep their
 * place on the page's edges.
 */
export const MonthSummary = ({
  metrics,
  className,
}: {
  metrics: StoreMetrics;
  className?: string;
}) => {
  const t = useTranslations("dashboard.home");
  const formatMoney = useFormatMoney();
  const growth = calculateGrowth(metrics.monthlyRevenue, metrics.previousPeriodRevenue);

  const figures: Array<{
    key: string;
    label: string;
    value: string | number;
    series: number[];
    trend?: number | null;
    ciel: Ciel;
  }> = [
    {
      key: "revenue",
      label: t("month.revenue"),
      value: formatMoney(metrics.monthlyRevenue),
      series: metrics.monthSeries.revenue,
      trend: growth,
      ciel: "ambre",
    },
    {
      key: "reservations",
      label: t("month.reservations"),
      value: metrics.reservationsThisMonth,
      series: metrics.monthSeries.reservations,
      ciel: "lagon",
    },
    {
      key: "customers",
      label: t("month.customers"),
      value: metrics.newCustomersThisMonth,
      series: metrics.monthSeries.customers,
      ciel: "violet",
    },
  ];

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <Link
              href="/dashboard/analytics/sales"
              data-month-summary
              className={cn(
                // Alone on its line on a phone, it takes the width.
                "group -m-m flex min-w-0 flex-col gap-m corner-l p-m max-sm:grow",
                "hover:bg-muted transition-colors duration-150",
                "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
                className,
              )}
            />
          }
        >
          <h2 className="inline-flex items-center gap-s text-body-l">
            {t("month.title")}
            <ArrowRight
              aria-hidden
              className="text-muted-foreground group-hover:text-foreground size-4 transition-[color,translate] group-hover:translate-x-0.5"
            />
          </h2>
          {/* Side by side from a tablet up, one under the other on a phone,
              where each drawing goes to the end of its line. The drawing
              stands on the figure's baseline, badge or not. */}
          <span className="flex flex-col gap-m sm:flex-row sm:flex-wrap sm:gap-x-xxl sm:gap-y-l">
            {figures.map((figure) => (
              <Stat
                key={figure.key}
                data-month-figure
                density="compact"
                render={<span />}
                className="gap-xxs"
              >
                <StatLabel render={<span />} className="sm:text-body-s">
                  {figure.label}
                </StatLabel>
                <StatMeta render={<span />} className="items-baseline gap-x-s">
                  <StatValue>{figure.value}</StatValue>
                  {figure.trend !== undefined && (
                    // The badge is the hover's stone: on hover it takes the
                    // card's white, so it never melts into the surface (`!`
                    // over the back office's badge rule).
                    <span title={t("month.growthHint")} className="empty:hidden">
                      <DashboardTrendBadge
                        trend={figure.trend}
                        neutral
                        className="transition-colors duration-150 group-hover:bg-card!"
                      />
                    </span>
                  )}
                  <MonthSparkline
                    series={figure.series}
                    ciel={figure.ciel}
                    className="ms-s max-sm:ms-auto"
                  />
                </StatMeta>
              </Stat>
            ))}
          </span>
        </TooltipTrigger>
        <TooltipContent>{t("month.seeAnalytics")}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

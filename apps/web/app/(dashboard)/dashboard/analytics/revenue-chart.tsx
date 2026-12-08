"use client";

import { useId } from "react";

import { useTranslations } from "next-intl";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TooltipContentProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";

import { ChartColumnIcon } from "@louez/ui/icons";
import { formatCurrency } from "@louez/utils";

import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { useFormatLocale } from "@/hooks/use-format-locale";

interface RevenueData {
  /** Pre-formatted bucket name — a day for the short periods, a month otherwise. */
  label: string;
  revenue: number;
  payments: number;
}

interface RevenueChartProps {
  data: RevenueData[];
  /** The store's current currency, the one these figures are counted in. */
  currency: string;
  initialDimension?: { width: number; height: number };
}

export const RevenueChart = ({ data, currency, initialDimension }: RevenueChartProps) => {
  const t = useTranslations("dashboard.statistics");
  const { intl: locale } = useFormatLocale();
  const gradientId = `revenue-fill-${useId().replace(/[^\w-]/g, "")}`;
  // French typography puts a no-break space before the colon.
  const labelSeparator = locale.startsWith("fr") ? "\u00A0:" : ":";
  const axisFormat = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 2,
  });

  if (data.every((point) => point.revenue === 0)) {
    return <DashboardEmptyState icon={ChartColumnIcon} description={t("noRevenueData")} />;
  }

  return (
    <div className="h-64 w-full sm:h-72">
      <ResponsiveContainer width="100%" height="100%" initialDimension={initialDimension}>
        <AreaChart
          data-demo-target="analytics-revenue-chart"
          data={data}
          margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.24} />
              <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="var(--border)"
            strokeOpacity={0.8}
            vertical={false}
          />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={16}
          />
          <YAxis
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            width={64}
            tickFormatter={(value: number) => axisFormat.format(value)}
          />
          <Tooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeOpacity: 0.4, strokeDasharray: "3 3" }}
            content={({ active, payload, label }: TooltipContentProps<ValueType, NameType>) => {
              if (active && payload && payload.length) {
                return (
                  <div className="bg-popover text-popover-foreground space-y-0.5 rounded-xl border px-3 py-2 text-xs shadow-raised">
                    <p className="text-sm font-medium">{label}</p>
                    <p className="text-muted-foreground">
                      {t("revenueAbbrev")}
                      {labelSeparator}{" "}
                      <span className="text-foreground font-semibold tabular-nums">
                        {formatCurrency(payload[0].value as number, currency, locale)}
                      </span>
                    </p>
                    <p className="text-muted-foreground tabular-nums">
                      {t("paymentsCount", { count: payload[0].payload.payments })}
                    </p>
                  </div>
                );
              }
              return null;
            }}
          />
          <Area
            type="monotone"
            dataKey="revenue"
            stroke="var(--primary)"
            strokeWidth={2}
            fillOpacity={1}
            fill={`url(#${gradientId})`}
            activeDot={{ r: 4, fill: "var(--primary)", stroke: "var(--background)", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

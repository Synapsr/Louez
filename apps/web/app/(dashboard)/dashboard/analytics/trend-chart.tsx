"use client";

import { useTranslations } from "next-intl";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TooltipContentProps } from "recharts";
import type { NameType, Payload, ValueType } from "recharts/types/component/DefaultTooltipContent";

import { ChartColumnIcon } from "@louez/ui/icons";

import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";

import { useFormatLocale } from "@/hooks/use-format-locale";

import { createAnalyticsNumberFormat } from "./stats-grid";

export interface TrendDataPoint {
  date: string;
  label: string;
  visitors: number;
  pageViews: number;
  conversions: number;
}

interface TrendChartProps {
  data: TrendDataPoint[];
  showConversions?: boolean;
  /** The two series' names, when they count something else than visitors and orders. */
  labels?: { visitors: string; conversions: string };
}

/** Same hues as the reservation status tokens, so charts and badges agree. */
const VISITORS_COLOR = "var(--primary)";
const CONVERSIONS_COLOR = "var(--reservation-confirmed)";

export const TrendChart = ({ data, showConversions = true, labels }: TrendChartProps) => {
  const t = useTranslations("dashboard.analytics");
  const { intl } = useFormatLocale();
  const numberFormat = createAnalyticsNumberFormat(intl);

  if (data.every((point) => point.visitors === 0 && point.pageViews === 0)) {
    return <DashboardEmptyState icon={ChartColumnIcon} description={t("noData")} />;
  }

  return (
    <div className="h-64 w-full sm:h-80">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="colorVisitors" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={VISITORS_COLOR} stopOpacity={0.3} />
              <stop offset="95%" stopColor={VISITORS_COLOR} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="colorConversions" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={CONVERSIONS_COLOR} stopOpacity={0.3} />
              <stop offset="95%" stopColor={CONVERSIONS_COLOR} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            minTickGap={16}
            dy={10}
          />
          <YAxis
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            width={40}
            allowDecimals={false}
            tickFormatter={(value: number) => numberFormat(value)}
          />
          <Tooltip
            cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
            content={({ active, payload, label }: TooltipContentProps<ValueType, NameType>) => {
              if (active && payload && payload.length) {
                return (
                  <div className="bg-card text-foreground min-w-36 corner-l edge-s p-l shadow-raised">
                    <p className="mb-s text-body-m font-medium">{label}</p>
                    <div className="space-y-xs">
                      {payload.map((entry: Payload<ValueType, NameType>) => (
                        <div
                          key={String(entry.name)}
                          className="flex items-center justify-between gap-xl text-body-m"
                        >
                          <span className="text-muted-foreground flex items-center gap-s">
                            <span
                              aria-hidden="true"
                              className="size-2 shrink-0 corner-full"
                              style={{ backgroundColor: entry.color }}
                            />
                            {entry.name}
                          </span>
                          <span className="font-heavy tabular-nums">
                            {typeof entry.value === "number"
                              ? numberFormat(entry.value)
                              : entry.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }
              return null;
            }}
          />
          <Legend
            verticalAlign="top"
            height={36}
            iconType="circle"
            iconSize={8}
            itemSorter={null}
            formatter={(value: string) => (
              <span className="text-muted-foreground text-body-m">{value}</span>
            )}
          />
          <Area
            type="monotone"
            dataKey="visitors"
            name={labels?.visitors ?? t("visitors")}
            stroke={VISITORS_COLOR}
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#colorVisitors)"
          />
          {showConversions && (
            <Area
              type="monotone"
              dataKey="conversions"
              name={labels?.conversions ?? t("conversions")}
              stroke={CONVERSIONS_COLOR}
              strokeWidth={2}
              fillOpacity={1}
              fill="url(#colorConversions)"
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

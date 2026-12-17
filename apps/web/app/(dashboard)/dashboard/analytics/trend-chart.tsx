"use client";

import { useTranslations } from "next-intl";
import { Tooltip } from "recharts";
import type { TooltipContentProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";

import { EvilAreaChart } from "@/components/evilcharts/charts/recharts-area-chart";
import type { ChartConfig } from "@/components/evilcharts/ui/recharts-chart";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { AnalyticsEmpty } from "./analytics-empty";
import { useMetricSelection } from "./metric-selection";
import { createAnalyticsNumberFormat } from "./analytics-number-format";

export interface TrendDataPoint {
  date: string;
  label: string;
  visitors: number;
  pageViews: number;
  conversions: number;
}

interface TrendChartProps {
  data: TrendDataPoint[];
  /** The series' names, when they count something else than visitors and orders. */
  labels?: { visitors: string; conversions: string; rate?: string };
  /** The empty state's title, when the page says it its own way. */
  emptyTitle?: string;
}

type Series = "visitors" | "conversions" | "rate";

/** One series at a time, in Outremer like the sales curve. */
const SERIES_COLOR = { light: ["var(--brand-outremer)"], dark: ["var(--brand-outremer)"] };
const CHART_CONFIG = {
  visitors: { colors: SERIES_COLOR },
  conversions: { colors: SERIES_COLOR },
  rate: { colors: SERIES_COLOR },
} satisfies ChartConfig;

export const TrendChart = ({ data, labels, emptyTitle }: TrendChartProps) => {
  const t = useTranslations("dashboard.analytics");
  const { intl } = useFormatLocale();
  const numberFormat = createAnalyticsNumberFormat(intl);
  const rateFormat = createAnalyticsNumberFormat(intl, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  // The strip's chosen tab (visitors by default), drawn alone.
  const selection = useMetricSelection();
  const single: Series =
    selection?.selected === "conversions" || selection?.selected === "rate"
      ? selection.selected
      : "visitors";

  if (data.every((point) => point.visitors === 0 && point.pageViews === 0)) {
    return <AnalyticsEmpty title={emptyTitle ?? t("noData")} />;
  }

  const names: Record<Series, string> = {
    visitors: labels?.visitors ?? t("visitors"),
    conversions: labels?.conversions ?? t("conversions"),
    rate: labels?.rate ?? t("conversionRate"),
  };
  const points = data.map((point) => ({
    ...point,
    rate: point.visitors > 0 ? point.conversions / point.visitors : 0,
  }));
  const formatValue = (value: number) =>
    single === "rate" ? rateFormat(value) : numberFormat(value);

  return (
    <EvilAreaChart
      data={points}
      config={CHART_CONFIG}
      curveType="monotone"
      className="aspect-auto h-64 sm:h-80"
      chartProps={{ margin: { top: 10, right: 10, left: 0, bottom: 0 } }}
    >
      <EvilAreaChart.Grid stroke="var(--border)" />
      <EvilAreaChart.XAxis dataKey="label" minTickGap={16} />
      <EvilAreaChart.YAxis
        width={single === "rate" ? 52 : 40}
        allowDecimals={single === "rate"}
        tickFormatter={(value: number) => formatValue(value)}
      />
      <Tooltip
        cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
        content={({ active, payload, label }: TooltipContentProps<ValueType, NameType>) => {
          if (active && payload && payload.length) {
            const value = payload[0].value;
            return (
              <div className="bg-card text-foreground space-y-xxs corner-l edge-s px-l py-m text-body-s shadow-raised">
                <p className="text-body-m font-medium">{label}</p>
                <p className="text-muted-foreground flex items-center justify-between gap-xl">
                  {names[single]}
                  <span className="text-foreground font-heavy tabular-nums">
                    {typeof value === "number" ? formatValue(value) : value}
                  </span>
                </p>
              </div>
            );
          }
          return null;
        }}
      />
      <EvilAreaChart.Area key={single} dataKey={single} strokeVariant="solid" strokeWidth={2}>
        <EvilAreaChart.ActiveDot variant="border" />
      </EvilAreaChart.Area>
    </EvilAreaChart>
  );
};

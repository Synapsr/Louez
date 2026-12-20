"use client";

import { useTranslations } from "next-intl";
import { Tooltip } from "recharts";
import type { TooltipContentProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";

import { formatCurrency } from "@louez/utils";

import { EvilAreaChart } from "@/components/evilcharts/charts/recharts-area-chart";
import type { ChartConfig } from "@/components/evilcharts/ui/recharts-chart";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { AnalyticsEmpty } from "./analytics-empty";
import { useMetricSelection } from "./metric-selection";
import { createAnalyticsNumberFormat } from "./analytics-number-format";

type RevenueData = {
  /** Pre-formatted bucket name — a day for the short periods, a month otherwise. */
  label: string;
  revenue: number;
  payments: number;
};

interface RevenueChartProps {
  data: RevenueData[];
  /** The store's current currency, the one these figures are counted in. */
  currency: string;
  initialDimension?: { width: number; height: number };
}

/** Outremer, the back-office's one colour, for whichever figure the strip charts. */
const CHART_COLOR = { light: ["var(--brand-outremer)"], dark: ["var(--brand-outremer)"] };
const CHART_CONFIG = {
  revenue: { colors: CHART_COLOR },
  payments: { colors: CHART_COLOR },
} satisfies ChartConfig;

export const RevenueChart = ({ data, currency, initialDimension }: RevenueChartProps) => {
  const t = useTranslations("dashboard.statistics");
  const { intl: locale } = useFormatLocale();
  // The strip's « Payments » tab draws their count instead.
  const selection = useMetricSelection();
  const metric = selection?.selected === "payments" ? "payments" : "revenue";
  const countFormat = createAnalyticsNumberFormat(locale);
  // French typography puts a no-break space before the colon.
  const labelSeparator = locale.startsWith("fr") ? "\u00A0:" : ":";
  const axisFormat = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    notation: "compact",
    maximumFractionDigits: 2,
  });

  if (data.every((point) => point.revenue === 0)) {
    return <AnalyticsEmpty title={t("noRevenueData")} />;
  }

  return (
    <div data-demo-target="analytics-revenue-chart">
      <EvilAreaChart
        data={data}
        config={CHART_CONFIG}
        curveType="monotone"
        initialDimension={initialDimension}
        className="aspect-auto h-64 sm:h-72"
        chartProps={{ margin: { top: 10, right: 10, left: 0, bottom: 0 } }}
      >
        <EvilAreaChart.Grid stroke="var(--border)" />
        <EvilAreaChart.XAxis dataKey="label" minTickGap={16} />
        <EvilAreaChart.YAxis
          width={metric === "revenue" ? 64 : 40}
          allowDecimals={metric === "revenue"}
          tickFormatter={(value: number) =>
            metric === "revenue" ? axisFormat.format(value) : countFormat(value)
          }
        />
        <Tooltip
          cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
          content={({ active, payload, label }: TooltipContentProps<ValueType, NameType>) => {
            if (active && payload && payload.length) {
              return (
                <div className="bg-card text-foreground space-y-xxs corner-l edge-s px-l py-m text-body-s shadow-raised">
                  <p className="text-body-m font-medium">{label}</p>
                  <p className="text-muted-foreground">
                    {t("revenueAbbrev")}
                    {labelSeparator}{" "}
                    <span className="text-foreground font-heavy tabular-nums">
                      {formatCurrency(payload[0].payload.revenue, currency, locale)}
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
        <EvilAreaChart.Area key={metric} dataKey={metric} strokeVariant="solid" strokeWidth={2}>
          <EvilAreaChart.ActiveDot variant="border" />
        </EvilAreaChart.Area>
      </EvilAreaChart>
    </div>
  );
};

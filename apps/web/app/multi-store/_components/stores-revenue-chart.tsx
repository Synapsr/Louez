"use client";

import { useState, useMemo, useEffect } from "react";
import { Tooltip } from "recharts";
import type { TooltipContentProps } from "recharts";
import type { NameType, ValueType, Payload } from "recharts/types/component/DefaultTooltipContent";
import { ChartColumnIcon } from "@louez/ui/icons";
import { Eye, EyeOff } from "lucide-react";
import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { cn, formatCurrency } from "@louez/utils";
import { EvilAreaChart } from "@/components/evilcharts/charts/recharts-area-chart";
import type { ChartConfig } from "@/components/evilcharts/ui/recharts-chart";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { StoreRevenueTrend } from "@/lib/dashboard/multi-store-metrics";
import { sharedCurrencyOf } from "@/lib/dashboard/util.multi-store-currency";

interface StoresRevenueChartProps {
  data: StoreRevenueTrend[];
  storeNames: string[];
  /** Store name → the currency its revenue is in. */
  storeCurrencies: Record<string, string>;
  translations: {
    title: string;
    description: string;
  };
  emptyMessage?: string;
}

/**
 * Series colours from the theme (Outremer first, the charts' colour, then the
 * reservation status fills, chart-2 and ink), so they follow light and dark
 * mode: eight distinct hues in the back office (blue, green, amber, violet,
 * red, stone, teal, ink). Evil Charts washes the areas out by its gradient.
 */
const CHART_COLORS = [
  { stroke: "var(--brand-outremer)" },
  { stroke: "var(--reservation-confirmed)" },
  { stroke: "var(--reservation-pending)" },
  { stroke: "var(--reservation-quote)" },
  { stroke: "var(--reservation-cancelled)" },
  { stroke: "var(--reservation-completed)" },
  { stroke: "var(--chart-2)" },
  { stroke: "var(--primary)" },
];

/**
 * A store's series key: its index, since the chart turns keys into CSS
 * variables and SVG ids, where a store name ("Test (Option)") cannot go.
 */
const seriesKey = (index: number) => `store${index}`;

interface StoreLegendItemProps {
  index: number;
  name: string;
  color: string;
  isVisible: boolean;
  totalRevenue: number;
  currency: string;
  onToggle: () => void;
}

function StoreLegendItem({
  index,
  name,
  color,
  isVisible,
  totalRevenue,
  currency,
  onToggle,
}: StoreLegendItemProps) {
  const { intl: formatLocale } = useFormatLocale();

  return (
    <button
      type="button"
      data-demo-store-toggle={index}
      aria-pressed={isVisible}
      onClick={onToggle}
      title={name}
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-m",
        "corner-l px-l py-m",
        "text-body-m font-medium",
        "outline-hidden transition-colors",
        "focus-visible:ring-ring/40 focus-visible:ring-[3px]",
        isVisible ? "bg-muted hover:bg-well-hover" : "text-muted-foreground hover:bg-muted/60",
      )}
    >
      <span
        className={cn(
          "size-2.5 shrink-0 corner-full transition-opacity",
          !isVisible && "opacity-30",
        )}
        style={{ backgroundColor: color }}
      />
      <span className="flex min-w-0 flex-col items-start gap-xxs">
        <span className={cn("max-w-60 truncate", !isVisible && "line-through")}>{name}</span>
        <span className="text-muted-foreground text-body-s tabular-nums">
          {formatCurrency(totalRevenue, currency, formatLocale)}
        </span>
      </span>
      {isVisible ? (
        <Eye className="text-muted-foreground ml-xs size-3.5 shrink-0" />
      ) : (
        <EyeOff className="ml-xs size-3.5 shrink-0" />
      )}
    </button>
  );
}

export function StoresRevenueChart({
  data,
  storeNames,
  storeCurrencies,
  translations,
  emptyMessage = "No data available",
}: StoresRevenueChartProps) {
  // Filter stores with at least some revenue during the period
  const storesWithRevenue = useMemo(() => {
    return storeNames.filter((name) => data.some((d) => (d[name] as number) > 0));
  }, [storeNames, data]);

  const [visibleStores, setVisibleStores] = useState<Set<string>>(() => new Set(storesWithRevenue));
  const { intl: formatLocale } = useFormatLocale();

  // Update visible stores when storesWithRevenue changes
  useEffect(() => {
    setVisibleStores(new Set(storesWithRevenue));
  }, [storesWithRevenue]);

  const hasData = storesWithRevenue.length > 0;
  const currencyOf = (name: string) => storeCurrencies[name] ?? "EUR";
  // One axis unit and one total only when the stores shown share a currency.
  const sharedCurrency = useMemo(
    () => sharedCurrencyOf(storesWithRevenue.map((name) => storeCurrencies[name] ?? "EUR")),
    [storesWithRevenue, storeCurrencies],
  );
  // Axis like Analyses: "14 k €" in French, compact, in the shared currency.
  const axisFormat = useMemo(
    () =>
      new Intl.NumberFormat(formatLocale, {
        ...(sharedCurrency ? { style: "currency" as const, currency: sharedCurrency } : {}),
        notation: "compact",
        maximumFractionDigits: 2,
      }),
    [formatLocale, sharedCurrency],
  );

  const visibleStoreNames = useMemo(
    () => storesWithRevenue.filter((name) => visibleStores.has(name)),
    [storesWithRevenue, visibleStores],
  );

  // Calculate total revenue for each store
  const storeTotals = useMemo(() => {
    return storesWithRevenue.reduce(
      (acc, name) => {
        acc[name] = data.reduce((sum, d) => sum + ((d[name] as number) || 0), 0);
        return acc;
      },
      {} as Record<string, number>,
    );
  }, [storesWithRevenue, data]);

  const toggleStore = (name: string) => {
    setVisibleStores((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        if (next.size > 1) {
          next.delete(name);
        }
      } else {
        next.add(name);
      }
      return next;
    });
  };

  const getColor = (index: number) => CHART_COLORS[index % CHART_COLORS.length];

  // The rows and colours keyed by store index (see seriesKey).
  const chartData = useMemo(
    () =>
      data.map((row) => {
        const keyed: Record<string, unknown> = { label: row.label };
        storeNames.forEach((name, index) => {
          keyed[seriesKey(index)] = row[name];
        });
        return keyed;
      }),
    [data, storeNames],
  );
  const chartConfig = useMemo(
    () =>
      Object.fromEntries(
        storeNames.map((name, index) => {
          const color = CHART_COLORS[index % CHART_COLORS.length].stroke;
          return [seriesKey(index), { label: name, colors: { light: [color], dark: [color] } }];
        }),
      ) satisfies ChartConfig,
    [storeNames],
  );

  if (!hasData) {
    return (
      <DashboardSectionCard
        title={translations.title}
        description={translations.description}
        icon={ChartColumnIcon}
        accent="success"
      >
        <DashboardEmptyState
          icon={ChartColumnIcon}
          description={emptyMessage}
          className="h-[300px]"
        />
      </DashboardSectionCard>
    );
  }

  return (
    <DashboardSectionCard
      title={translations.title}
      description={translations.description}
      icon={ChartColumnIcon}
      accent="success"
      contentClassName="space-y-4"
    >
      {/* Interactive Legend */}
      <div className="flex flex-wrap gap-m">
        {storesWithRevenue.map((name) => {
          const originalIndex = storeNames.indexOf(name);
          return (
            <StoreLegendItem
              key={name}
              index={originalIndex}
              name={name}
              color={getColor(originalIndex).stroke}
              isVisible={visibleStores.has(name)}
              totalRevenue={storeTotals[name]}
              currency={currencyOf(name)}
              onToggle={() => toggleStore(name)}
            />
          );
        })}
      </div>

      {/* Chart */}
      <EvilAreaChart
        data={chartData}
        config={chartConfig}
        curveType="monotone"
        className="aspect-auto h-64 sm:h-[300px]"
        chartProps={{ margin: { top: 10, right: 10, left: 0, bottom: 0 } }}
      >
        <EvilAreaChart.Grid stroke="var(--border)" />
        <EvilAreaChart.XAxis dataKey="label" minTickGap={16} />
        <EvilAreaChart.YAxis
          width={64}
          tickFormatter={(value: number) => axisFormat.format(value)}
        />
        <Tooltip
          cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
          content={({ active, payload, label }: TooltipContentProps<ValueType, NameType>) => {
            if (active && payload && payload.length) {
              const total = payload.reduce(
                (sum: number, entry: Payload<ValueType, NameType>) =>
                  sum + ((entry.value as number) || 0),
                0,
              );
              return (
                <div className="bg-background corner-m edge-s p-l shadow-raised">
                  <p className="mb-m font-medium">{label}</p>
                  <div className="space-y-s">
                    {payload.map((entry: Payload<ValueType, NameType>) => {
                      const index = Number(String(entry.dataKey).replace("store", ""));
                      const name = storeNames[index] ?? String(entry.name);
                      return (
                        <div
                          key={String(entry.dataKey)}
                          className="flex items-center justify-between gap-xl text-body-m"
                        >
                          <span className="flex items-center gap-m">
                            <span
                              className="size-2.5 shrink-0 corner-full"
                              style={{ backgroundColor: getColor(index).stroke }}
                            />
                            <span className="text-muted-foreground">{name}</span>
                          </span>
                          <span className="font-medium tabular-nums">
                            {formatCurrency(entry.value as number, currencyOf(name), formatLocale)}
                          </span>
                        </div>
                      );
                    })}
                    {payload.length > 1 && sharedCurrency && (
                      <>
                        <div className="edge-t-s my-s" />
                        <div className="flex items-center justify-between gap-xl text-body-m font-medium">
                          <span>Total</span>
                          <span className="tabular-nums">
                            {formatCurrency(total, sharedCurrency, formatLocale)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            }
            return null;
          }}
        />
        {visibleStoreNames.map((name) => {
          const key = seriesKey(storeNames.indexOf(name));
          return (
            <EvilAreaChart.Area key={key} dataKey={key} strokeVariant="solid" strokeWidth={2}>
              <EvilAreaChart.ActiveDot variant="border" />
            </EvilAreaChart.Area>
          );
        })}
      </EvilAreaChart>
    </DashboardSectionCard>
  );
}

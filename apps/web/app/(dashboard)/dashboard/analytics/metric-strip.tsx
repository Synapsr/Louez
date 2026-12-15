"use client";

import type { ReactNode } from "react";

import { Skeleton } from "@louez/ui";
import { cn } from "@louez/utils";

import { DashboardTrendBadge } from "@/components/dashboard/shared/dashboard-trend-badge";

import { useMetricSelection } from "./metric-selection";

export interface Metric {
  key: string;
  label: string;
  value: ReactNode;
  trend?: number | null;
  /** One line of context under the value. */
  detail?: ReactNode;
  /** The curve can draw it: the figure is then a tab. */
  charted?: boolean;
  /** Where the site's feature demos point (`data-demo-target`). */
  demoTarget?: string;
}

/**
 * The page's figures in one strip, no card and no icon: hairlines above,
 * below and between them, two a row on a phone, four once the page is
 * 48rem wide. The first figure of each row starts on the page's edge.
 * The charted figures are tabs: the chosen one takes an ink line on top
 * and the curve below draws it.
 */
export const MetricStrip = ({ metrics }: { metrics: Metric[] }) => {
  const selection = useMetricSelection();
  const tabs = selection !== null;

  return (
    <div
      role={tabs ? "tablist" : undefined}
      className="grid grid-cols-2 edge-y-s @3xl/analytics:grid-cols-4"
    >
      {metrics.map((metric, index) => {
        const isTab = tabs && metric.charted;
        const isSelected = isTab && selection?.selected === metric.key;
        const className = cn(
          "relative flex min-w-0 flex-col gap-xs py-l pr-l text-left",
          cellEdges(index),
          isTab && "group cursor-pointer focus-visible:outline-none",
          isSelected &&
            "before:bg-foreground before:absolute before:inset-x-0 before:-top-px before:h-0.5",
        );
        const content = (
          <>
            <span
              className={cn(
                "text-muted-foreground truncate text-body-s",
                isTab && "group-hover:text-foreground group-focus-visible:underline",
                isSelected && "text-foreground font-medium",
              )}
            >
              {metric.label}
            </span>
            <span className="flex flex-wrap items-center gap-x-m gap-y-xxs">
              <span className="text-body-xl font-heavy tabular-nums sm:text-body-xxl">
                {metric.value}
              </span>
              <DashboardTrendBadge trend={metric.trend} />
            </span>
            {metric.detail ? (
              <span className="text-muted-foreground line-clamp-2 text-body-s">
                {metric.detail}
              </span>
            ) : null}
          </>
        );
        return isTab ? (
          <button
            key={metric.key}
            data-demo-target={metric.demoTarget}
            type="button"
            role="tab"
            aria-selected={isSelected}
            className={className}
            onClick={() => selection?.select(metric.key)}
          >
            {content}
          </button>
        ) : (
          <div key={metric.key} data-demo-target={metric.demoTarget} className={className}>
            {content}
          </div>
        );
      })}
    </div>
  );
};

/** The hairline before each figure but the first of its row, and between the rows. */
const cellEdges = (index: number) =>
  cn(
    index % 2 === 1 && "edge-l-s pl-xl",
    index === 2 && "@3xl/analytics:edge-l-s @3xl/analytics:pl-xl",
    index >= 2 && "edge-t-s @3xl/analytics:edge-t-none",
  );

export const MetricStripSkeleton = () => (
  <div className="grid grid-cols-2 edge-y-s @3xl/analytics:grid-cols-4">
    {Array.from({ length: 4 }, (_, index) => (
      <div key={index} className={cn("flex flex-col gap-s py-l pr-l", cellEdges(index))}>
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-7 w-20 corner-s sm:h-8" />
        <Skeleton className="h-3 w-28" />
      </div>
    ))}
  </div>
);

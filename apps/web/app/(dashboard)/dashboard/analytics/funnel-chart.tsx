"use client";

import { cn } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";

import { createAnalyticsNumberFormat } from "./analytics-number-format";

export interface FunnelStep {
  label: string;
  value: number;
}

interface FunnelChartProps {
  steps: FunnelStep[];
  className?: string;
}

/** Progressively lighter Outremer, the charts' colour — one metric, one hue. */
const STEP_FILLS = [
  "bg-brand-outremer",
  "bg-brand-outremer/70",
  "bg-brand-outremer/45",
  "bg-brand-outremer/25",
];

export const FunnelChart = ({ steps, className }: FunnelChartProps) => {
  const { intl } = useFormatLocale();
  const numberFormat = createAnalyticsNumberFormat(intl);
  const percentFormat = createAnalyticsNumberFormat(intl, {
    style: "percent",
    maximumFractionDigits: 0,
  });

  if (steps.length === 0) {
    return null;
  }

  const maxValue = steps[0]?.value || 1;

  return (
    <div className={cn("space-y-l", className)}>
      {steps.map((step, index) => {
        const percentage = maxValue > 0 ? (step.value / maxValue) * 100 : 0;
        const previousValue = steps[index - 1]?.value ?? 0;
        const conversionRate =
          index === 0 ? 100 : previousValue > 0 ? (step.value / previousValue) * 100 : 0;

        return (
          <div key={step.label} className="space-y-s">
            <div className="flex items-center justify-between gap-l text-body-m">
              <span className="truncate font-medium">{step.label}</span>
              <div className="flex shrink-0 items-center gap-m">
                <span className="font-heavy tabular-nums">{numberFormat(step.value)}</span>
                <span className="text-muted-foreground tabular-nums">
                  {percentFormat(Math.round(percentage) / 100)}
                </span>
              </div>
            </div>
            <div className="bg-muted relative h-6 w-full overflow-hidden corner-m">
              <div
                className={cn(
                  "absolute inset-y-0 left-0 corner-m transition-all duration-500",
                  STEP_FILLS[index] ?? "bg-brand-outremer/25",
                )}
                // A later step can outnumber the first (more product views
                // than visits): the bar stops at its track, the figure above
                // still says how much.
                style={{ width: `${Math.min(percentage, 100)}%` }}
              />
              {index > 0 && conversionRate < 100 && (
                <span
                  className={cn(
                    "absolute inset-y-0 right-2 flex items-center",
                    "text-body-s tabular-nums",
                    "text-muted-foreground",
                  )}
                >
                  {percentFormat(Math.round(conversionRate) / 100)}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

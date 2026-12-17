"use client";

import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import {
  DASHBOARD_ACCENT_FILL,
  type DashboardAccent,
} from "@/components/dashboard/shared/dashboard-accent";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { AnalyticsNothing } from "./analytics-section";
import { createAnalyticsNumberFormat } from "./analytics-number-format";

export interface DeviceStats {
  mobile: number;
  tablet: number;
  desktop: number;
}

const DEVICE_ACCENTS: Record<keyof DeviceStats, DashboardAccent> = {
  mobile: "progress",
  desktop: "success",
  tablet: "pending",
};

interface DeviceBreakdownProps {
  data: DeviceStats;
  className?: string;
}

export const DeviceBreakdown = ({ data, className }: DeviceBreakdownProps) => {
  const t = useTranslations("dashboard.analytics");
  const { intl } = useFormatLocale();
  const numberFormat = createAnalyticsNumberFormat(intl);
  const percentFormat = createAnalyticsNumberFormat(intl, {
    style: "percent",
    maximumFractionDigits: 0,
  });
  const deviceValues = (Object.keys(DEVICE_ACCENTS) as Array<keyof DeviceStats>).map((key) => ({
    key,
    value: Number(data[key]) || 0,
  }));
  const total = deviceValues.reduce((sum, device) => sum + device.value, 0);

  if (total === 0) {
    return <AnalyticsNothing>{t("noData")}</AnalyticsNothing>;
  }

  const devices = deviceValues
    .map(({ key, value }) => ({
      key,
      label: t(key),
      value,
      percentage: Math.round((value / total) * 100),
      accent: DEVICE_ACCENTS[key],
    }))
    .sort((a, b) => b.value - a.value);

  return (
    <div className={cn("space-y-xl", className)}>
      <div className="bg-muted flex h-2.5 w-full overflow-hidden corner-full">
        {devices.map((device) => (
          <div
            key={device.key}
            className={cn(
              "h-full transition-all duration-500",
              DASHBOARD_ACCENT_FILL[device.accent],
            )}
            style={{ width: `${device.percentage}%` }}
          />
        ))}
      </div>

      <div className="space-y-m">
        {devices.map((device) => (
          <div key={device.key} className="flex items-center justify-between gap-l">
            <div className="flex min-w-0 items-center gap-m">
              <span
                aria-hidden="true"
                className={cn(
                  "size-2.5 shrink-0 corner-full",
                  DASHBOARD_ACCENT_FILL[device.accent],
                )}
              />
              <span className="truncate text-body-m">{device.label}</span>
            </div>
            <div className="flex shrink-0 items-center gap-m text-body-m">
              <span className="font-medium tabular-nums">{numberFormat(device.value)}</span>
              <span className="text-muted-foreground tabular-nums">
                ({percentFormat(device.percentage / 100)})
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

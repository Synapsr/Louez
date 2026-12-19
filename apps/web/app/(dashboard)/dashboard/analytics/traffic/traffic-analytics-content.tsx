"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import { AnalyticsSection } from "../analytics-section";
import { MetricSelectionProvider } from "../metric-selection";

interface TrafficAnalyticsContentProps {
  metrics: ReactNode;
  trendChart: ReactNode;
  funnel: ReactNode;
  topProducts: ReactNode;
  devices: ReactNode;
}

/**
 * The traffic page on the page's own sheet: the figures in a strip, the
 * visits' curve with the conversion funnel beside it, then the most viewed
 * products and the devices.
 */
export const TrafficAnalyticsContent = ({
  metrics,
  trendChart,
  funnel,
  topProducts,
  devices,
}: TrafficAnalyticsContentProps) => {
  const t = useTranslations("dashboard.analytics");
  return (
    <MetricSelectionProvider initial="visitors">
      <div className="flex flex-col gap-xxl sm:gap-[calc(var(--space-xxl)*1.5)]">
        {metrics}

        {/* Side by side once the page is 50rem wide; beside the assistant
            panel they stack, the funnel's labels no longer cut to « V. ». */}
        <div className="grid gap-xxl @[50rem]/analytics:grid-cols-3 @[50rem]/analytics:gap-[calc(var(--space-xxl)*1.5)]">
          {/* The strip's chosen tab names the curve, it needs no title. */}
          <div className="min-w-0 @[50rem]/analytics:col-span-2">{trendChart}</div>

          <AnalyticsSection
            title={t("conversionFunnel")}
            description={t("conversionFunnelDescription")}
          >
            {funnel}
          </AnalyticsSection>
        </div>

        <div className="grid gap-xxl @[50rem]/analytics:grid-cols-3 @[50rem]/analytics:gap-[calc(var(--space-xxl)*1.5)]">
          <AnalyticsSection
            title={t("topProducts")}
            description={t("topProductsDescription")}
            className="@[50rem]/analytics:col-span-2"
          >
            {topProducts}
          </AnalyticsSection>

          <AnalyticsSection title={t("devices")} description={t("devicesDescription")}>
            {devices}
          </AnalyticsSection>
        </div>
      </div>
    </MetricSelectionProvider>
  );
};

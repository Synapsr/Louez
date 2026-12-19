"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import { AnalyticsSection } from "../analytics-section";
import { MetricSelectionProvider } from "../metric-selection";

interface SalesAnalyticsContentProps {
  metrics: ReactNode;
  revenueChart: ReactNode;
  paymentMethods: ReactNode;
  sideFacts: ReactNode;
  topProducts: ReactNode;
  topCustomers: ReactNode;
}

/**
 * The sales page on the page's own sheet, no cards and no icon tiles: the
 * figures in a strip, the receipts' curve with the payment methods and what
 * is still to come beside it, then the two rankings.
 */
export const SalesAnalyticsContent = ({
  metrics,
  revenueChart,
  paymentMethods,
  sideFacts,
  topProducts,
  topCustomers,
}: SalesAnalyticsContentProps) => {
  const t = useTranslations("dashboard.statistics");
  return (
    <MetricSelectionProvider initial="revenue">
      <div className="flex flex-col gap-xxl sm:gap-[calc(var(--space-xxl)*1.5)]">
        {metrics}

        {/* Side by side once the page is 56rem wide: narrower, the methods'
            amounts cannot fit beside their names. */}
        <div className="grid gap-xxl @4xl/analytics:grid-cols-3 @4xl/analytics:gap-[calc(var(--space-xxl)*1.5)]">
          {/* The strip's chosen tab names the curve: no title, only what it counts. */}
          <div className="flex min-w-0 flex-col gap-m @4xl/analytics:col-span-2">
            {revenueChart}
            <p className="text-muted-foreground text-body-s">{t("revenueChartDescription")}</p>
          </div>

          <AnalyticsSection title={t("paymentMethods.title")}>
            {paymentMethods}
            {sideFacts}
          </AnalyticsSection>
        </div>

        <AnalyticsSection title={t("topProducts.title")} description={t("topProducts.description")}>
          {topProducts}
        </AnalyticsSection>

        <AnalyticsSection
          title={t("topCustomers.title")}
          description={t("topCustomers.description")}
        >
          {topCustomers}
        </AnalyticsSection>
      </div>
    </MetricSelectionProvider>
  );
};

"use client";

import { useMemo, useState } from "react";

import { AnalyticsLayoutContent } from "@/app/(dashboard)/dashboard/analytics/analytics-layout-content";
import type { Period } from "@/app/(dashboard)/dashboard/analytics/period";
import { RevenueChart } from "@/app/(dashboard)/dashboard/analytics/revenue-chart";
import { PaymentMethodsBreakdown } from "@/app/(dashboard)/dashboard/analytics/sales/payment-methods-breakdown";
import { SalesAnalyticsContent } from "@/app/(dashboard)/dashboard/analytics/sales/sales-analytics-content";
import {
  type SalesFigures,
  SalesMetricStrip,
  SalesSideFacts,
} from "@/app/(dashboard)/dashboard/analytics/sales/sales-figures";
import { TopCustomersTable } from "@/app/(dashboard)/dashboard/analytics/sales/top-customers-table";
import { TopProductsTable } from "@/app/(dashboard)/dashboard/analytics/top-products-table";
import { UnifiedPeriodFilter } from "@/app/(dashboard)/dashboard/analytics/unified-period-filter";
import { DashboardSceneFrame } from "@/components/landing-demos/dashboard-scene-frame";
import type { FeatureSceneProps } from "@/components/landing-demos/feature-demo.types";
import { useDemoLocale } from "@/components/landing-demos/use-demo-locale";
import { resolveFormatLocale } from "@/lib/i18n/format-locale";
import { createDemoAnalytics } from "@/lib/landing-demos/analytics";

export const AnalyticsDemoPage = ({ period }: Pick<FeatureSceneProps, "period">) => {
  const locale = useDemoLocale();
  const [selectedPeriod, setSelectedPeriod] = useState<Period>("30d");
  const data = useMemo(
    () => createDemoAnalytics(selectedPeriod, locale, period),
    [selectedPeriod, locale, period],
  );
  const { intl: formatLocale } = resolveFormatLocale(locale);
  const figures: SalesFigures = {
    payments: data.stats,
    reservationStats: data.reservationStats,
    duration: data.duration,
    occupancy: data.occupancy,
    upcoming: data.upcoming,
  };

  return (
    <DashboardSceneFrame
      page="analytics"
      pages={["analytics"]}
      pathname="/dashboard/analytics/sales"
    >
      <AnalyticsLayoutContent
        periodFilter={
          <UnifiedPeriodFilter
            className="shrink-0"
            period={selectedPeriod}
            onPeriodChange={setSelectedPeriod}
          />
        }
      >
        <SalesAnalyticsContent
          metrics={
            <SalesMetricStrip
              figures={figures}
              currency={data.currency}
              formatLocale={formatLocale}
            />
          }
          revenueChart={
            <RevenueChart
              data={data.revenue}
              currency={data.currency}
              initialDimension={{ width: 640, height: 288 }}
            />
          }
          paymentMethods={<PaymentMethodsBreakdown data={data.methods} currency={data.currency} />}
          sideFacts={
            <SalesSideFacts
              figures={figures}
              currency={data.currency}
              formatLocale={formatLocale}
            />
          }
          topProducts={<TopProductsTable {...data.topProducts} currency={data.currency} readOnly />}
          topCustomers={
            <TopCustomersTable customers={data.customers} currency={data.currency} readOnly />
          }
        />
      </AnalyticsLayoutContent>
    </DashboardSceneFrame>
  );
};

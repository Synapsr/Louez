"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  CalendarSolidIcon,
  ChartColumnIcon,
  CreditCardSolidIcon,
  ParticipantsSolidIcon,
  ProductSolidIcon,
} from "@louez/ui/icons";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";

interface SalesAnalyticsContentProps {
  revenueHero: ReactNode;
  revenueChart: ReactNode;
  paymentMethods: ReactNode;
  stats: ReactNode;
  rentalActivity: ReactNode;
  topProducts: ReactNode;
  topCustomers: ReactNode;
}

export const SalesAnalyticsContent = ({
  revenueHero,
  revenueChart,
  paymentMethods,
  stats,
  rentalActivity,
  topProducts,
  topCustomers,
}: SalesAnalyticsContentProps) => {
  const t = useTranslations("dashboard.statistics");
  return (
    // Section descriptions may take two lines here (the shared card clamps them
    // to one from `sm`): they explain what each figure counts.
    <div className="space-y-xl sm:space-y-xxl sm:[&_[data-slot=card-description]]:line-clamp-2">
      {/* Three columns only once the page is 56rem wide (`xl` with the
          sidebar open): narrower, the methods card is a ~240px column where
          its amounts cannot fit. The page's width, not the screen's: the
          assistant panel takes its share too. */}
      <div className="grid gap-xl sm:gap-xxl @4xl/analytics:grid-cols-3">
        <DashboardSectionCard
          title={t("revenueChart")}
          description={t("revenueChartDescription")}
          icon={ChartColumnIcon}
          accent="success"
          className="@4xl/analytics:col-span-2"
          contentClassName="space-y-4"
        >
          {revenueHero}

          {revenueChart}
        </DashboardSectionCard>

        <DashboardSectionCard
          title={t("paymentMethods.title")}
          description={t("paymentMethods.description")}
          icon={CreditCardSolidIcon}
          accent="primary"
        >
          {paymentMethods}
        </DashboardSectionCard>
      </div>

      {stats}

      <DashboardSectionCard title={t("rentalActivity")} icon={CalendarSolidIcon} accent="progress">
        {rentalActivity}
      </DashboardSectionCard>

      <DashboardSectionCard
        title={t("topProducts.title")}
        description={t("topProducts.description")}
        icon={ProductSolidIcon}
        accent="submitted"
      >
        {topProducts}
      </DashboardSectionCard>

      <DashboardSectionCard
        title={t("topCustomers.title")}
        description={t("topCustomers.description")}
        icon={ParticipantsSolidIcon}
        accent="progress"
      >
        {topCustomers}
      </DashboardSectionCard>
    </div>
  );
};

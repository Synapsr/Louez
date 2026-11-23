"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

interface AnalyticsLayoutContentProps {
  children: ReactNode;
  periodFilter: ReactNode;
}

export const AnalyticsLayoutContent = ({ children, periodFilter }: AnalyticsLayoutContentProps) => {
  const t = useTranslations("dashboard.analytics");
  const tNav = useTranslations("dashboard.navigation");
  const pathname = usePathname();
  // Like the assistant's pages, each page is titled by its own name (the
  // sidebar's) and says what it holds; the breadcrumb carries the section's.
  // The section holds two pages and sales is its default one.
  const page = pathname.includes("/analytics/traffic")
    ? { title: tNav("analyticsTraffic"), description: t("trafficDescription") }
    : { title: tNav("analyticsSales"), description: t("salesDescription") };
  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="truncate text-xl font-bold tracking-tight sm:text-2xl">{page.title}</h1>
          <p className="text-muted-foreground text-sm sm:text-base">{page.description}</p>
        </div>
        {periodFilter}
      </div>

      {children}
    </div>
  );
};

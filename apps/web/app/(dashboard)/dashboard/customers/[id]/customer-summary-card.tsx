"use client";

import { formatDistanceToNow } from "date-fns";
import { useTranslations } from "next-intl";

import { formatCurrency } from "@louez/utils";

import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { useFormatLocale } from "@/hooks/use-format-locale";

import type { CustomerStats } from "./customer-detail.types";

interface CustomerSummaryCardProps {
  stats: CustomerStats;
  lastRentalStart: Date | null;
  currency: string;
  className?: string;
}

/** "Résumé": the customer's four figures, compact, under what needs doing. */
export const CustomerSummaryCard = ({
  stats,
  lastRentalStart,
  currency,
  className,
}: CustomerSummaryCardProps) => {
  const t = useTranslations("dashboard.customers");
  const { intl: formatLocale, dateFns: dateLocale } = useFormatLocale();

  const figures = [
    {
      key: "reservations",
      label: t("totalReservations"),
      value: stats.totalReservations,
      hint: t("completedCount", { count: stats.completedReservations }),
    },
    {
      key: "spent",
      label: t("totalSpent"),
      value: formatCurrency(stats.totalSpent, currency, formatLocale),
      hint: t("detail.spentScope"),
    },
    {
      key: "average",
      label: t("averageOrder"),
      value: formatCurrency(stats.avgOrderValue, currency, formatLocale),
    },
    {
      key: "lastRental",
      label: t("detail.lastRental"),
      value: lastRentalStart
        ? formatDistanceToNow(lastRentalStart, { addSuffix: true, locale: dateLocale })
        : t("detail.never"),
    },
  ];

  return (
    <DashboardSectionCard title={t("detail.summary")} className={className}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
        {figures.map((figure) => (
          <div key={figure.key} className="min-w-0">
            <dt className="text-muted-foreground text-xs">{figure.label}</dt>
            <dd className="mt-0.5 text-lg font-semibold tabular-nums leading-tight">
              {figure.value}
            </dd>
            {figure.hint && <dd className="text-muted-foreground mt-0.5 text-xs">{figure.hint}</dd>}
          </div>
        ))}
      </dl>
    </DashboardSectionCard>
  );
};

"use client";

import { formatDistanceToNow } from "date-fns";
import { useTranslations } from "next-intl";

import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { cn, formatCurrency } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";

import type { CustomerStats } from "./customer-detail.types";

interface CustomerSummaryCardProps {
  stats: CustomerStats;
  lastRentalStart: Date | null;
  currency: string;
  className?: string;
}

/**
 * The customer's four figures, always on top of the record (zeros for a new
 * customer): what they booked, spent, spend on average, and when last.
 */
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
    <section
      aria-label={t("detail.summary")}
      className={cn("edge-b-s border-border pb-xxl", className)}
    >
      <DescriptionList layout="grid" className="grid-cols-2 gap-x-xl gap-y-xl sm:grid-cols-4">
        {figures.map((figure) => (
          <DescriptionItem key={figure.key} className="min-w-0">
            <DescriptionTerm className="text-body-s">{figure.label}</DescriptionTerm>
            <DescriptionDetails className="text-body-xl font-medium tabular-nums">
              {figure.value}
            </DescriptionDetails>
            {figure.hint && (
              <DescriptionDetails className="text-muted-foreground text-body-s">
                {figure.hint}
              </DescriptionDetails>
            )}
          </DescriptionItem>
        ))}
      </DescriptionList>
    </section>
  );
};

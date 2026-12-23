"use client";

import { useLocale } from "next-intl";
import {
  ChartColumnSolidIcon,
  ParticipantsSolidIcon,
  ReservationsSolidIcon,
} from "@louez/ui/icons";
import { DashboardStatCard } from "@/components/dashboard/shared/dashboard-stat-card";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { MultiStoreMetrics } from "@/lib/dashboard/multi-store-metrics";
import { formatCount, formatMultiStoreAmount } from "./format";

interface AggregateStatsProps {
  metrics: MultiStoreMetrics;
  translations: {
    totalRevenue: string;
    reservations: string;
    pending: string;
    customers: string;
    newCustomers: string;
  };
  vsPreviousPeriod: string;
}

export function AggregateStats({ metrics, translations, vsPreviousPeriod }: AggregateStatsProps) {
  const locale = useLocale();
  const { intl: formatLocale } = useFormatLocale();

  return (
    <div className="grid gap-xl md:grid-cols-3">
      <DashboardStatCard
        title={translations.totalRevenue}
        value={formatMultiStoreAmount(metrics.totalRevenue, metrics.currency, formatLocale)}
        trend={metrics.revenueGrowth}
        subtitle={vsPreviousPeriod}
        icon={ChartColumnSolidIcon}
        accent="success"
      />
      <DashboardStatCard
        title={translations.reservations}
        value={formatCount(metrics.totalReservations, locale)}
        subtitle={
          metrics.pendingReservations > 0
            ? `(${formatCount(metrics.pendingReservations, locale)} ${translations.pending})`
            : undefined
        }
        icon={ReservationsSolidIcon}
        accent="progress"
      />
      <DashboardStatCard
        title={translations.customers}
        value={formatCount(metrics.totalCustomers, locale)}
        subtitle={
          metrics.newCustomers > 0
            ? `(+${formatCount(metrics.newCustomers, locale)} ${translations.newCustomers})`
            : undefined
        }
        icon={ParticipantsSolidIcon}
        accent="submitted"
      />
    </div>
  );
}

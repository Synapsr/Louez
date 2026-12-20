"use client";

import { useTranslations } from "next-intl";

import type { SalesWindow } from "@louez/api/services/sales-window";
import type {
  AverageRentalDurationStats,
  getSalesPaymentStats,
  OccupancyStats,
  PeriodReservationStats,
  UpcomingRevenueStats,
} from "@louez/api/services/sales-analytics";
import { formatCurrency } from "@louez/utils";

import { AnalyticsFact } from "../analytics-section";
import { type Metric, MetricStrip } from "../metric-strip";

/** Every figure of the sales page around its curve and its rankings. */
export interface SalesFigures {
  payments: Awaited<ReturnType<typeof getSalesPaymentStats>>;
  reservationStats: PeriodReservationStats;
  duration: AverageRentalDurationStats;
  occupancy: OccupancyStats;
  upcoming: UpcomingRevenueStats;
}

interface SalesFiguresProps {
  figures: SalesFigures;
  /** The store's current currency, the one these figures are counted in. */
  currency: string;
  formatLocale: string;
}

/** Below two days a rental reads better in hours than in fractions of a day. */
const DURATION_DAYS_THRESHOLD_HOURS = 48;

const useSalesFigureFormats = ({ figures, currency, formatLocale }: SalesFiguresProps) => {
  const t = useTranslations("dashboard.statistics");
  const money = (amount: number) => formatCurrency(amount, currency, formatLocale);
  const avgHours = figures.duration.avgMinutes === null ? null : figures.duration.avgMinutes / 60;
  return {
    t,
    money,
    duration:
      avgHours === null
        ? "—"
        : avgHours >= DURATION_DAYS_THRESHOLD_HOURS
          ? t("durationDays", { days: avgHours / 24 })
          : t("durationHours", { hours: Math.round(avgHours) }),
    // One decimal, in the locale's percent format ("1,8 %" in French).
    occupancy: new Intl.NumberFormat(formatLocale, {
      style: "percent",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(figures.occupancy.rate / 100),
  };
};

/**
 * The strip above the curve: the receipts and the payments are the curve's
 * tabs, bookings and duration follow. Occupancy sits beside the curve. Under
 * it, as prod wrote under the revenue, the period's exact bounds in the
 * store's time zone: the preset's name alone never says which days count.
 */
export const SalesMetricStrip = (
  props: SalesFiguresProps & {
    /** The period counted; absent in the landing demo, whose dates are made up. */
    window?: Pick<SalesWindow, "start" | "end" | "timezone">;
  },
) => {
  const { t, money, duration } = useSalesFigureFormats(props);
  const { window } = props;
  const periodFormat = window
    ? new Intl.DateTimeFormat(props.formatLocale, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: window.timezone,
      })
    : null;
  const { payments, reservationStats, duration: durationStats } = props.figures;

  const metrics: Metric[] = [
    {
      key: "revenue",
      label: t("revenueAbbrev"),
      value: money(payments.periodRevenue),
      trend: payments.revenueGrowth,
      charted: true,
      detail: payments.revenueGrowth === null ? undefined : t("vsLastPeriod"),
    },
    {
      key: "payments",
      label: t("topCustomers.payments"),
      value: payments.periodPaymentCount,
      charted: true,
      detail: t("avgPaymentInline", { amount: money(payments.avgPaymentValue) }),
    },
    {
      key: "reservations",
      label: t("reservations"),
      value: reservationStats.reservationCount,
      trend: reservationStats.growth,
      detail: reservationStats.growth === null ? undefined : t("vsLastPeriod"),
    },
    {
      key: "duration",
      label: t("avgRentalDuration"),
      value: duration,
      detail: t("onReservations", { count: durationStats.reservationCount }),
    },
  ];

  return (
    <div className="flex flex-col gap-s">
      <MetricStrip metrics={metrics} />
      {window && periodFormat && (
        <p className="text-muted-foreground text-body-s" data-sales-period-bounds>
          {periodFormat.format(window.start)} – {periodFormat.format(window.end)} ({window.timezone}
          )
        </p>
      )}
    </div>
  );
};

/** The figures beside the curve, under the payment methods: the fleet, and what is still to come in. */
export const SalesSideFacts = (props: SalesFiguresProps) => {
  const { t, money, occupancy } = useSalesFigureFormats(props);
  const { payments, occupancy: occupancyStats, upcoming } = props.figures;
  return (
    <div className="divide-y edge-t-s">
      <div data-demo-target="analytics-occupancy">
        <AnalyticsFact
          label={t("occupancyRate")}
          detail={t("occupancySubtitle", { count: occupancyStats.availableUnits })}
          value={occupancy}
        />
      </div>
      <AnalyticsFact
        label={t("upcomingRevenue")}
        detail={t("upcomingRevenueCount", { count: upcoming.reservationCount })}
        value={money(upcoming.revenue)}
      />
      <AnalyticsFact
        label={t("totalRevenue")}
        detail={t("sinceBeginning")}
        value={money(payments.totalRevenue)}
      />
    </div>
  );
};

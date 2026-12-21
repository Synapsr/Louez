import type { HomeViewProps } from "@/components/dashboard/home/home-view";
import type { PendingHomeReservation } from "@/components/dashboard/home/home-types";
import { getPendingUrgency } from "@/lib/dashboard/util.pending-urgency";
import { getStoreDay, getStoreDayOffset, getStoreDayStart } from "@/lib/dashboard/util.store-day";
import type { createDemoReservationPages } from "./reservations";

type DemoRows = ReturnType<typeof createDemoReservationPages>["rows"];

const TIMEZONE = "Europe/Paris";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** When a demo request was made: a few days before it starts, never in the future. */
const requestedAt = (row: DemoRows[number], index: number, now: Date) =>
  new Date(Math.min(row.startDate.getTime() - (2 + (index % 4)) * DAY, now.getTime() - 5 * HOUR));

/**
 * The dashboard home of the demo shop, as the home page computes it from the store's rows: the
 * day is the one `anchor` falls on, read an hour and a half before it, so its first hand-overs
 * are still ahead.
 */
export const createDemoHome = ({
  rows,
  anchor,
  productCount,
  storeSlug,
}: {
  rows: DemoRows;
  anchor: Date;
  productCount: number;
  storeSlug: string;
}): HomeViewProps => {
  const now = new Date(anchor.getTime() - 1.5 * HOUR);
  const day = getStoreDay(now, TIMEZONE);
  // What leaves and what comes back on a day: a booking still to hand over, or still out.
  const on = (offset: number) => ({
    departures: rows.filter(
      (row) => row.status === "confirmed" && getStoreDayOffset(day, row.startDate) === offset,
    ),
    returns: rows.filter(
      (row) =>
        (row.status === "confirmed" || row.status === "ongoing") &&
        getStoreDayOffset(day, row.endDate) === offset,
    ),
  });
  const { departures, returns } = on(0);
  const week = Array.from({ length: 7 }, (_, offset) => {
    const date = on(offset);
    return {
      date: getStoreDayStart(day, offset),
      departures: date.departures.length,
      returns: date.returns.length,
    };
  });
  const requests: PendingHomeReservation[] = rows
    .map((row, index) => ({ ...row, createdAt: requestedAt(row, index, now) }))
    .filter((row) => row.status === "pending")
    .map((row) => ({ ...row, urgency: getPendingUrgency(day, row.startDate) }))
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  // As the home does, a request whose start has passed is summed up in one line.
  const pending = requests.filter((row) => row.urgency?.kind !== "past");
  // The month to date as running totals, one point a day: what was paid, booked and who booked.
  const elapsed = -getStoreDayOffset(day, day.monthStart);
  const month = Array.from({ length: elapsed + 1 }, (_, date) => {
    const end = getStoreDayStart(day, date - elapsed + 1);
    return rows.filter((row, index) => {
      const at = requestedAt(row, index, now);
      return at >= day.monthStart && at < end;
    });
  });
  const revenue = (items: DemoRows) => items.reduce((sum, row) => sum + Number(row.rentalPaid), 0);
  const customers = (items: DemoRows) => new Set(items.map((row) => row.customer.id)).size;
  return {
    firstName: "Alex",
    timeOfDay: day.timeOfDay,
    storeState: "established",
    metrics: {
      productCount,
      activeProductCount: productCount,
      draftProductCount: 0,
      customerCount: customers(rows),
      newCustomersThisMonth: customers(month.at(-1) ?? []),
      totalReservations: rows.length,
      reservationsThisMonth: month.at(-1)?.length ?? 0,
      completedReservations: rows.filter((row) => row.status === "completed").length,
      pendingReservations: requests.length,
      confirmedReservations: rows.filter((row) => row.status === "confirmed").length,
      ongoingReservations: rows.filter((row) => row.status === "ongoing").length,
      todaysDepartures: departures.length,
      todaysReturns: returns.length,
      overdueDepartures: 0,
      overdueReturns: 0,
      monthlyRevenue: revenue(month.at(-1) ?? []),
      previousPeriodRevenue: 0,
      monthSeries: {
        revenue: month.map(revenue),
        reservations: month.map((items) => items.length),
        customers: month.map(customers),
      },
    },
    storeSlug,
    storeIconUrl: null,
    showRequests: true,
    pending,
    pastPendingCount: requests.length - pending.length,
    departures,
    returns,
    hasHandledToday: false,
    overdue: [],
    week,
    nextActivity: null,
    firstDay: null,
    paymentsSetup: null,
    isFromReeent: false,
    nextStep: null,
    today: day.todayStart,
    now,
    showPlaces: false,
    showPreparation: false,
  };
};

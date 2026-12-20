"use client";
import type { BrowserCatalog } from "@/lib/demo/browser-catalog";
import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Calendar, Clock, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@louez/ui";
import { ActivityCardView } from "@/components/dashboard/home/activity-card-view";
import { AdaptiveHeader } from "@/components/dashboard/home/adaptive-header";
import { DashboardStatCard } from "@/components/dashboard/shared/dashboard-stat-card";
import { ReservationsTableView } from "@/app/(dashboard)/dashboard/reservations/reservations-table-view";
import { ReservationsViewSwitcher } from "@/app/(dashboard)/dashboard/reservations/reservations-view-switcher";
import { ReservationsPageHeading } from "@/app/(dashboard)/dashboard/reservations/reservations-page-heading";
import { ReservationsCalendarView } from "@/app/(dashboard)/dashboard/reservations/calendar/calendar-view";
import { PlanningTimeline } from "@/app/(dashboard)/dashboard/reservations/calendar/planning-timeline";
import type {
  SortField,
  SortDirection,
  ReservationStatus,
} from "@/app/(dashboard)/dashboard/reservations/reservations-types";
import type { RentalPeriodValue } from "@/components/storefront/date-picker/core/types";
import type { DemoBooking } from "@/lib/landing-demos/fixtures";
import {
  createDemoPlanningEntries,
  createDemoReservationPages,
  getDemoToday,
} from "@/lib/landing-demos/reservations";
import { DashboardSceneFrame } from "./dashboard-scene-frame";
import { useDemoLocale } from "./use-demo-locale";

export type DemoView = "dashboard" | "list" | "calendar" | "planning";
export const PlanningScene = ({
  catalog,
  firstStatus,
  onCreate,
  onViewChange,
  period,
  onOpenReservation,
  booking,
  initialView = "dashboard",
  busy = false,
}: {
  catalog?: BrowserCatalog;
  firstStatus?: ReservationStatus;
  onCreate?: () => void;
  onViewChange?: (view: DemoView) => void;
  period: RentalPeriodValue;
  booking: DemoBooking;
  initialView?: DemoView;
  /** A working shop read from today, instead of the few bookings around the demo period. */
  busy?: boolean;
  onOpenReservation: (
    index: number,
    booking: DemoBooking,
    period: RentalPeriodValue,
    status: ReservationStatus,
  ) => void;
}) => {
  const t = useTranslations("dashboard.home");
  const tReservations = useTranslations("dashboard.reservations");
  const [view, setCurrentView] = useState<DemoView>(initialView);
  const setView = (next: DemoView) => {
    if (view === next) return;
    onViewChange?.(next);
    setCurrentView(next);
  };
  const [sort, setSort] = useState<SortField>("number");
  const [direction, setDirection] = useState<SortDirection>("asc");
  const locale = useDemoLocale();
  const data = useMemo(
    () => createDemoReservationPages(period, booking, locale, busy, catalog?.products, firstStatus),
    [period, booking, locale, busy, catalog, firstStatus],
  );
  const anchor = busy ? getDemoToday(period) : period.start;
  const planning = useMemo(() => createDemoPlanningEntries(data.calendar), [data.calendar]);
  const rows = data.rows;
  const sorted = [...rows].sort((a, b) => {
    const comparison =
      sort === "startDate"
        ? a.startDate.getTime() - b.startDate.getTime()
        : sort === "amount"
          ? Number(a.subtotalAmount) - Number(b.subtotalAmount)
          : sort === "number"
            ? Number(a.number) - Number(b.number)
            : (a.status ?? "").localeCompare(b.status ?? "");
    return comparison * (direction === "asc" ? 1 : -1);
  });
  const select = (id: string) => {
    const index = rows.findIndex((row) => row.id === id);
    if (index < 0) return;
    const row = rows[index];
    onOpenReservation(
      index,
      data.bookings[index],
      { start: row.startDate, end: row.endDate },
      row.status ?? "confirmed",
    );
  };
  const activities = rows.slice(0, 3).map((row) => ({
    ...row,
    items: row.items.flatMap((item) =>
      Array.from({ length: item.quantity }, (_, index) => ({
        id: `${item.id}-${index}`,
        product: item.product,
      })),
    ),
  }));
  const pendingCount = rows.filter((row) => row.status === "pending").length;
  return (
    <DashboardSceneFrame
      page={view === "dashboard" ? "dashboard" : "reservations"}
      pages={["dashboard", "reservations"]}
      onNavigate={(page) => setView(page === "dashboard" ? "dashboard" : "list")}
    >
      <div
        data-demo-scene="planning"
        data-demo-page={view}
        className={
          view === "calendar" || view === "planning"
            ? "flex h-[calc(100svh-7.5rem)] min-h-96 flex-col gap-4"
            : "space-y-6"
        }
      >
        {view === "dashboard" ? (
          <>
            <AdaptiveHeader
              firstName="Alex"
              timeOfDay="morning"
              storeState="active"
              actionHref="/demos/landing/planning"
              onNavigate={() => setView("list")}
              metrics={{
                productCount: data.products.length,
                activeProductCount: data.products.length,
                draftProductCount: 0,
                customerCount: 24,
                newCustomersThisMonth: 6,
                totalReservations: 24,
                reservationsThisMonth: 9,
                completedReservations: 0,
                pendingReservations: pendingCount,
                confirmedReservations: 16,
                ongoingReservations: 4,
                todaysDepartures: 3,
                todaysReturns: 2,
                overdueDepartures: 0,
                overdueReturns: 0,
                monthlyRevenue: 1280,
                previousPeriodRevenue: 1080,
                // The header reads no series; one day keeps the shape whole.
                monthSeries: { revenue: [1280], reservations: [9], customers: [6] },
              }}
            />
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <DashboardStatCard
                title={t("stats.todaysDepartures")}
                value="3"
                icon={ArrowUpRight}
                accent="success"
                subtitle={t("stats.toDeliver")}
              />
              <DashboardStatCard
                title={t("stats.todaysReturns")}
                value="2"
                icon={ArrowDownRight}
                accent="progress"
                subtitle={t("stats.toRecover")}
              />
              <DashboardStatCard
                title={t("stats.pendingRequests")}
                value={pendingCount}
                icon={Clock}
                accent="pending"
              />
              <DashboardStatCard
                title={t("stats.totalReservations")}
                value={rows.length}
                icon={Calendar}
                accent="neutral"
              />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div data-demo-target="departures">
                <ActivityCardView
                  title={t("activity.departures")}
                  description={t("activity.departuresDescription")}
                  icon={ArrowUpRight}
                  accent="success"
                  reservations={activities}
                  emptyMessage={t("activity.noDepartures")}
                  viewAllHref="/demos/landing/planning"
                  reservationSource="home_departure"
                  onSelectReservation={(reservation) => select(reservation.id)}
                  onViewAll={() => setView("list")}
                />
              </div>
              <ActivityCardView
                title={t("activity.returns")}
                description={t("activity.returnsDescription")}
                icon={ArrowDownRight}
                accent="progress"
                reservations={activities.slice(1)}
                emptyMessage={t("activity.noReturns")}
                viewAllHref="/demos/landing/planning"
                reservationSource="home_return"
                onSelectReservation={(reservation) => select(reservation.id)}
                onViewAll={() => setView("calendar")}
              />
            </div>
          </>
        ) : (
          <>
            <ReservationsPageHeading
              actions={
                <>
                  <ReservationsViewSwitcher view={view} onViewChange={setView} />
                  <Button
                    disabled={!onCreate}
                    onClick={onCreate}
                    aria-label={tReservations("createReservation")}
                    className="max-xl:size-9 max-xl:px-0"
                  >
                    <Plus className="h-4 w-4" />
                    <span className="max-xl:hidden">{tReservations("createReservation")}</span>
                  </Button>
                </>
              }
            />
            {view === "list" ? (
              <ReservationsTableView
                reservations={sorted}
                currency="EUR"
                timezone="Europe/Paris"
                currentSort={sort}
                currentSortDirection={direction}
                onSortChange={(next) => {
                  setDirection(next === sort && direction === "asc" ? "desc" : "asc");
                  setSort(next);
                }}
                loadingAction={null}
                readOnly
                handleStatusChange={async () => undefined}
                openRejectDialog={() => undefined}
                onOpenReservation={(reservation) => select(reservation.id)}
                getReservationHref={() => "/demos/landing/reservation"}
              />
            ) : view === "planning" ? (
              <PlanningTimeline
                products={data.products}
                reservations={planning}
                initialDate={anchor}
                currency="EUR"
                storeId="demo-store"
                readOnly
                persistFilters={false}
                onOpenReservation={select}
                getReservationHref={() => "/demos/landing/reservation"}
              />
            ) : (
              <ReservationsCalendarView
                products={data.products}
                reservations={data.calendar}
                initialDate={anchor}
                currency="EUR"
                storeId="demo-store"
                storeHasReservations
                readOnly
                persistFilters={false}
                onOpenReservation={select}
                getReservationHref={() => "/demos/landing/reservation"}
              />
            )}
          </>
        )}
      </div>
    </DashboardSceneFrame>
  );
};

"use client";
import type { BrowserCatalog } from "@/lib/demo/browser-catalog";
import { useMemo, useState } from "react";
import { HomeView } from "@/components/dashboard/home/home-view";
import { useStore } from "@/contexts/store-context";
import { ReservationsCardView } from "@/app/(dashboard)/dashboard/reservations/reservations-card-view";
import { ReservationsViewSwitcher } from "@/app/(dashboard)/dashboard/reservations/reservations-view-switcher";
import { ReservationsPageHeading } from "@/app/(dashboard)/dashboard/reservations/reservations-page-heading";
import { ReservationsCalendarView } from "@/app/(dashboard)/dashboard/reservations/calendar/calendar-view";
import { PlanningTimeline } from "@/app/(dashboard)/dashboard/reservations/calendar/planning-timeline";
import type { ReservationStatus } from "@/app/(dashboard)/dashboard/reservations/reservations-types";
import type { RentalPeriodValue } from "@/components/storefront/date-picker/core/types";
import type { DemoBooking } from "@/lib/landing-demos/fixtures";
import { createDemoHome } from "@/lib/landing-demos/home";
import {
  createDemoPlanningEntries,
  createDemoReservationPages,
  getDemoToday,
} from "@/lib/landing-demos/reservations";
import { DashboardSceneFrame, type DashboardSceneExit } from "./dashboard-scene-frame";
import { useDemoCalendarCache } from "./use-demo-calendar-cache";
import {
  getReservationsSceneTarget,
  type ReservationsSceneView,
} from "./util.dashboard-scene-pages";
import { useDemoLocale } from "./use-demo-locale";

export type DemoView = "dashboard" | ReservationsSceneView;
export const PlanningScene = ({
  catalog,
  firstStatus,
  onLeave,
  onViewChange,
  period,
  onOpenReservation,
  booking,
  initialView = "dashboard",
  busy = false,
}: {
  catalog?: BrowserCatalog;
  firstStatus?: ReservationStatus;
  /** A destination of the dashboard the scene does not have (dashboard-scene-frame). */
  onLeave?: (exit: DashboardSceneExit) => void;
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
  const { storeSlug } = useStore();
  const [view, setCurrentView] = useState<DemoView>(initialView);
  const setView = (next: DemoView) => {
    if (view === next) return;
    onViewChange?.(next);
    setCurrentView(next);
  };
  const locale = useDemoLocale();
  const data = useMemo(
    () => createDemoReservationPages(period, booking, locale, busy, catalog?.products, firstStatus),
    [period, booking, locale, busy, catalog, firstStatus],
  );
  const anchor = useMemo(() => (busy ? getDemoToday(period) : period.start), [busy, period]);
  useDemoCalendarCache(data.calendar, anchor);
  const planning = useMemo(() => createDemoPlanningEntries(data.calendar), [data.calendar]);
  const rows = data.rows;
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
  const pendingCount = rows.filter((row) => row.status === "pending").length;
  const home = useMemo(
    () => createDemoHome({ rows, anchor, productCount: data.products.length, storeSlug }),
    [rows, anchor, data.products.length, storeSlug],
  );
  // The dashboard's own links: a reservation's file, or the list in one of its views.
  const openReservations = (href: string) => {
    const target = getReservationsSceneTarget(href);
    if ("reservationId" in target) select(target.reservationId);
    else setView(target.view);
  };
  return (
    <DashboardSceneFrame
      page={view === "dashboard" ? "dashboard" : "reservations"}
      pages={["dashboard", "reservations"]}
      pendingCount={pendingCount}
      onNavigate={(page, href) =>
        page === "dashboard" ? setView("dashboard") : openReservations(href)
      }
      onLeave={onLeave}
    >
      <div
        data-demo-scene="planning"
        data-demo-page={view}
        className={
          view === "calendar" || view === "planning"
            ? // The reservations page's own height, less the demo banner above the shell.
              "flex h-[calc(100svh-3.5rem-var(--dashboard-gutter)-var(--dashboard-tabbar-h,0px)-0.5rem-var(--demo-banner-h,0px))] min-h-96 flex-col gap-4 md:h-[calc(100svh-7.5rem-var(--demo-banner-h,0px))]"
            : "space-y-6"
        }
      >
        {view === "dashboard" ? (
          <HomeView {...home} />
        ) : (
          <>
            <ReservationsPageHeading
              actions={<ReservationsViewSwitcher view={view} onViewChange={setView} />}
            />
            {view === "list" ? (
              // The list as V3 shows it by default, and always on a phone: one card per
              // reservation. Its actions open the reservation, where the demo hands over.
              <ReservationsCardView
                reservations={rows}
                currency="EUR"
                timezone="Europe/Paris"
                loadingAction={null}
                handleStatusChange={async (event, reservation) => {
                  event.preventDefault();
                  select(reservation.id);
                }}
                openRejectDialog={(event, reservation) => {
                  event.preventDefault();
                  select(reservation.id);
                }}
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
              />
            )}
          </>
        )}
      </div>
    </DashboardSceneFrame>
  );
};

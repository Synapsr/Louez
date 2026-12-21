"use client";

import { useSyncExternalStore } from "react";

import { useSearchParams } from "next/navigation";

import { Card, CardContent, Skeleton } from "@louez/ui";
import { PageHeader, PageHeaderActions, PageHeaderContent } from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

import {
  DataTableSkeleton,
  ListToolbarSkeleton,
  SegmentedTabsSkeleton,
  TabsSkeleton,
} from "@/components/dashboard/shared/page-skeletons";

import { useStore } from "@/contexts/store-context";

import { RESERVATION_VIEWS, type ReservationView } from "./calendar/calendar-query";
import { TimelineSkeleton } from "./calendar/timeline-skeleton";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

const noSubscription = () => () => {};

/**
 * The view the page will open on: the one the URL names, otherwise the one
 * this store last used (reservations-page-content.tsx keeps it in the
 * browser), otherwise the list. The server, which cannot read the browser,
 * draws the list.
 */
const useLandingView = (): ReservationView => {
  const searchParams = useSearchParams();
  const { storeId } = useStore();
  const storedView = useSyncExternalStore(
    noSubscription,
    () => {
      try {
        return window.localStorage.getItem(`louez:reservations-view:v1:${storeId}`);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const asked = searchParams.get("view") ?? storedView;
  return RESERVATION_VIEWS.find((view) => view === asked) ?? "list";
};

/**
 * The list's reservations while they load: the cards (always on a phone) or,
 * on a computer that chose it, the table, with the real list's frame and
 * columns.
 */
export const ReservationListSkeleton = ({
  display,
  rows = 6,
}: {
  display: "cards" | "table";
  rows?: number;
}) => {
  const cards = (
    <div className="@container/list space-y-l">
      {range(rows).map((row) => (
        <Card key={row} className="corner-l">
          {/* The status tile, set into the card's edge as on the list */}
          <Skeleton className="absolute inset-y-[2px] start-[2px] w-14 rounded-[calc(var(--radius-l)-2px)] max-sm:hidden" />
          <CardContent className="p-l sm:ps-[4.375rem]">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-l gap-y-l sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-y-m @3xl/list:min-h-[4.625rem] @3xl/list:gap-y-xs @5xl/list:min-h-0 @5xl/list:grid-cols-[minmax(0,1fr)_16.5rem_10rem_auto_auto]">
              {/* Number and status over the customer */}
              <div className="min-w-0 space-y-xs sm:row-span-2 sm:self-center">
                <div className="flex min-h-6 items-center gap-m">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-6 w-24 corner-full" />
                </div>
                <div className="flex h-6 items-center">
                  <Skeleton className={cn("h-4", ["w-40", "w-32", "w-44"][row % 3])} />
                </div>
              </div>
              {/* The dates */}
              <div className="hidden row-span-2 items-center gap-l self-center @5xl/list:flex">
                <Skeleton className="h-9 w-20" />
                <Skeleton className="h-4 w-8" />
                <Skeleton className="h-9 w-20" />
              </div>
              {/* What is paid and signed */}
              <div className="hidden row-span-2 flex-col items-start gap-xs self-center @5xl/list:flex">
                <Skeleton className="h-6 w-20 corner-full" />
                <Skeleton className="h-6 w-36 corner-full" />
              </div>
              {/* The items' photo */}
              <Skeleton className="mx-m hidden aspect-4/3 h-12 self-center corner-s @3xl/list:row-span-2 sm:block" />
              {/* The amount and the next step */}
              <div className="flex flex-col items-end gap-xs self-start justify-self-end @3xl/list:row-span-2 @3xl/list:min-w-52">
                <Skeleton className="h-6 w-20" />
                <Skeleton className="h-9 w-36 max-sm:hidden" />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );

  if (display === "cards") return <div aria-busy="true">{cards}</div>;

  return (
    <div aria-busy="true">
      <div className="sm:hidden">{cards}</div>
      <DataTableSkeleton
        className="hidden sm:block"
        rows={rows + 2}
        columns={[
          { cell: "text", width: "w-16", className: "w-[100px]" },
          { cell: "lines" },
          { cell: "text", width: "w-24", className: "hidden md:table-cell" },
          { cell: "lines", width: "w-28" },
          { cell: "number", align: "end" },
          { cell: "badge" },
          { cell: "badge", className: "hidden lg:table-cell" },
          { cell: "menu", className: "w-[50px]" },
        ]}
      />
    </div>
  );
};

/**
 * The reservations page while it loads, in the view it will open on: the
 * title, the view switch and the page's buttons; then the list (status
 * tabs, bar, cards or table) or the calendar or planning.
 */
export const ReservationsPageSkeleton = () => {
  const view = useLandingView();
  const searchParams = useSearchParams();
  const display = searchParams.get("display") === "table" ? "table" : "cards";
  const isList = view === "list";

  return (
    <div
      aria-busy="true"
      className={cn(
        isList
          ? "space-y-xxl"
          : // The calendar and the planning fill the content box (reservations-page-content.tsx).
            "flex h-[calc(100svh-var(--dashboard-header-h,3.5rem)-var(--dashboard-gutter)-var(--dashboard-tabbar-h,0px)-0.5rem)] flex-col gap-l overflow-hidden md:h-[calc(100svh-7.5rem)] md:gap-xxl",
      )}
    >
      <PageHeader className="flex-col flex-nowrap items-stretch gap-xl lg:flex-row lg:items-center">
        <PageHeaderContent className="hidden sm:block">
          <Skeleton className="h-7 w-48 sm:h-8" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </PageHeaderContent>
        <PageHeaderActions className="shrink gap-xs sm:gap-m">
          <SegmentedTabsSkeleton className="w-28 sm:w-76" />
          <div className="flex-1 sm:hidden" />
          <Skeleton className="size-9" />
          <Skeleton className="size-9" />
          <Skeleton className="size-9 md:hidden" />
        </PageHeaderActions>
      </PageHeader>

      {isList ? (
        <>
          <div className="space-y-xl">
            <TabsSkeleton
              widths={["w-12", "w-20", "w-16", "w-24", "w-20", "w-24", "w-24"]}
              className="max-lg:hidden"
            />
            <Skeleton className="h-11 w-full sm:h-9 sm:w-64 lg:hidden" />
            <ListToolbarSkeleton
              controls={[
                "flex-1 sm:w-72 sm:flex-none",
                "w-24 sm:hidden",
                "w-45 max-sm:hidden",
                "w-64 max-sm:hidden",
              ]}
              end={["w-20 max-sm:hidden"]}
            />
          </div>
          <ReservationListSkeleton display={display} />
        </>
      ) : (
        <TimelineSkeleton variant={view} rows={view === "planning" ? 9 : 12} />
      )}
    </div>
  );
};

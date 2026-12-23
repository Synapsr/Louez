"use client";

import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { hashKey, keepPreviousData, useQuery } from "@tanstack/react-query";
import { Archive, LayoutGrid, Plus, Table2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { parseAsInteger, parseAsStringLiteral, useQueryState, useQueryStates } from "nuqs";

import {
  Button,
  ToggleGroup,
  ToggleGroupItem,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@louez/ui";
import { CalendarSyncIcon } from "@louez/ui/icons";
import type { ReservationListSettings } from "@louez/types";
import { cn } from "@louez/utils";

import { Pagination } from "@/components/ui/pagination";
import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";
import { FilteredEmptyState } from "@/components/dashboard/shared/filtered-empty-state";
import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { BlurOverlay, LimitBanner } from "@/components/dashboard/upgrade-modal";
import { createDashboardReturnTo } from "@/lib/dashboard/util.reservation-navigation";
import type { LimitStatus } from "@/lib/plan-limits";
import type { ListReservationsInput } from "@louez/api/contracts/reservations";

import { RESERVATION_VIEWS, type ReservationView } from "./calendar/calendar-query";
import { CalendarExportModal } from "./calendar/calendar-export-modal";
import { ReservationsCalendarView } from "./calendar/calendar-view";
import { PlanningTimeline } from "./calendar/planning-timeline";
import type { Product as CalendarProduct } from "./calendar/types";
import { ReservationConfirmDialogs, useReservationActions } from "./reservations-actions";
import type { ReservationsDevState } from "./reservations-dev-samples";
import { ReservationsCardView } from "./reservations-card-view";
import { ReservationsFilters } from "./reservations-filters";
import { ReservationListSkeleton, ReservationTableSkeleton } from "./reservations-page-skeleton";
import { hasReservationListFilters, toReservationListInput } from "./reservations-list-query";
import { ReservationTableViewMenu } from "./reservation-table-view-menu";
import { ReservationsTableView } from "./reservations-table-view";
import { ReservationsPageHeading } from "./reservations-page-heading";
import { ReservationsViewSwitcher } from "./reservations-view-switcher";
import type { Reservation, ReservationCounts, ReservationsPage } from "./reservations-types";
import {
  reservationListQueryOptions,
  usePrefetchReservationList,
  useReservationListState,
} from "./use-reservation-list";
import { useReservationTableLayout } from "./use-reservation-table-layout";

const RESERVATION_PAGE_SIZES = [10, 25, 50] as const;

/** The status tabs' counts, for rows the page holds itself (the dev sample). */
const countReservations = (rows: Reservation[]): ReservationCounts => {
  const counts: ReservationCounts = {
    all: rows.length,
    pending: 0,
    confirmed: 0,
    ongoing: 0,
    completed: 0,
    cancelled: 0,
    quote: 0,
  };
  for (const row of rows) {
    if (row.status && row.status in counts) counts[row.status as keyof ReservationCounts] += 1;
  }
  return counts;
};

interface ReservationsPageContentProps {
  view: ReservationView;
  restorePreferredView: boolean;
  /**
   * The page the server read for the URL the page opened on: the list's query
   * takes it for that input only, as if it had just fetched it.
   */
  initialList?: { input: ListReservationsInput; data: ReservationsPage; updatedAt: number };
  calendarData: {
    products: CalendarProduct[];
  };
  storeHasReservations: boolean;
  storeId: string;
  /** The signed-in member, whose own table layout this browser keeps. */
  userId: string;
  /** The table's columns the store's members start from (`settings.reservationList`). */
  tableDefault: ReservationListSettings;
  limits: LimitStatus;
  currency?: string;
  timezone?: string;
  /** Development only: the state the list is shown in (`?devState=`), `real` otherwise. */
  devState: ReservationsDevState | "real";
  /** The sample rows of the dev states that show a list, read by the server. */
  devSample?: Reservation[];
  /** The dev states' menu, in the header, in development only. */
  devStatesMenu?: ReactNode;
}

export function ReservationsPageContent({
  view,
  restorePreferredView,
  initialList,
  calendarData,
  storeHasReservations,
  storeId,
  userId,
  tableDefault,
  limits,
  currency,
  timezone,
  devState,
  devSample,
  devStatesMenu,
}: ReservationsPageContentProps) {
  const t = useTranslations("dashboard.reservations");
  const tCalendar = useTranslations("dashboard.calendar");
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [mountedTimelineViews, setMountedTimelineViews] = useState<
    Set<Exclude<ReservationView, "list">>
  >(() => (view === "list" ? new Set() : new Set([view])));
  const searchParams = useSearchParams();
  const [{ view: activeView }, setReservationViewState] = useQueryStates(
    {
      view: parseAsStringLiteral(RESERVATION_VIEWS).withDefault(view),
      page: parseAsInteger,
    },
    {
      history: "push",
      shallow: true,
      clearOnDefault: false,
    },
  );

  useEffect(() => {
    if (!restorePreferredView || searchParams.has("view")) return;

    let preferredView: ReservationView | undefined;
    try {
      const storedView = window.localStorage.getItem(`louez:reservations-view:v1:${storeId}`);
      preferredView = RESERVATION_VIEWS.find((candidate) => candidate === storedView);
    } catch {
      return;
    }

    if (!preferredView || preferredView === activeView) return;

    if (preferredView !== "list") {
      setMountedTimelineViews((mountedViews) => {
        if (mountedViews.has(preferredView)) return mountedViews;
        return new Set(mountedViews).add(preferredView);
      });
    }

    void setReservationViewState({ view: preferredView, page: null }, { history: "replace" });
  }, [activeView, restorePreferredView, searchParams, setReservationViewState, storeId]);

  // Filters, search, sort and page: the URL holds them, changed without a
  // server round trip; the list's query follows.
  const [listState, setListState] = useReservationListState();
  const prefetchList = usePrefetchReservationList();
  const { period, search, page: currentPage, pageSize: currentPageSize } = listState;

  const isListView = activeView === "list";

  // Filters, sort and page are all in the URL, so the current search string is
  // enough to put the user back on the exact list they left.
  const listReturnTo = useMemo(
    () => createDashboardReturnTo("/dashboard/reservations", searchParams),
    [searchParams],
  );

  // List display mode — cards are the historical default users know; the
  // table is opt-in. URL-persisted so links keep the chosen display.
  const [displayMode, setDisplayMode] = useQueryState(
    "display",
    parseAsStringLiteral(["cards", "table"] as const)
      .withDefault("cards")
      .withOptions({ history: "replace" }),
  );

  const handleViewChange = useCallback(
    (nextView: ReservationView) => {
      if (nextView === activeView) return;

      try {
        window.localStorage.setItem(`louez:reservations-view:v1:${storeId}`, nextView);
      } catch {
        // URL state remains the source of truth when browser storage is unavailable.
      }

      if (nextView !== "list") {
        setMountedTimelineViews((mountedViews) => {
          if (mountedViews.has(nextView)) return mountedViews;
          return new Set(mountedViews).add(nextView);
        });
      }
      void setReservationViewState({ view: nextView, page: null });
    },
    [activeView, setReservationViewState, storeId],
  );

  // The table's columns: the member's on this browser, else the store's.
  const tableLayout = useReservationTableLayout({ userId, storeId, storeDefault: tableDefault });

  // Actions hook
  const { loadingAction, handleStatusChange, openRejectDialog, confirmDialogsProps } =
    useReservationActions();

  const listInput = toReservationListInput(listState);
  const listQueryOptions = reservationListQueryOptions(listInput);
  // The server's page is this query's first data only for the input it was
  // read for; any other key fetches its own.
  const isInitialList =
    initialList !== undefined &&
    hashKey(listQueryOptions.queryKey) ===
      hashKey(reservationListQueryOptions(initialList.input).queryKey);
  const reservationsQuery = useQuery({
    ...listQueryOptions,
    // The calendar and the planning read their own queries.
    enabled: isListView,
    initialData: isInitialList ? initialList.data : undefined,
    initialDataUpdatedAt: isInitialList ? initialList.updatedAt : undefined,
    placeholderData: keepPreviousData,
  });

  // The dev states stand in for the query: their sample, paged here, or nothing.
  const devEmpty = devState === "empty" || devState === "noResults";
  const reservations = devEmpty
    ? []
    : devSample
      ? devSample.slice((currentPage - 1) * currentPageSize, currentPage * currentPageSize)
      : (reservationsQuery.data?.items ?? []);
  const counts: ReservationCounts =
    devState === "empty" || devState === "error"
      ? countReservations([])
      : devSample
        ? countReservations(devSample)
        : (reservationsQuery.data?.counts ?? countReservations([]));
  const totalCount = devSample
    ? devSample.length
    : devEmpty
      ? 0
      : (reservationsQuery.data?.totalCount ?? null);
  const isError = devState === "error" || (devState === "real" && reservationsQuery.isError);
  const hasNextPage = totalCount !== null && currentPage * currentPageSize < totalCount;
  const prefetchNextPage = () => {
    if (hasNextPage && !reservationsQuery.isPlaceholderData)
      prefetchList({ page: currentPage + 1 });
  };

  // Determine which reservations to show vs blur
  const displayLimit = limits.limit;
  const hasLimit = displayLimit !== null;
  const isOverLimit = limits.isOverLimit;

  const visibleReservations =
    hasLimit && isOverLimit ? reservations.slice(0, displayLimit) : reservations;
  const blurredReservations = hasLimit && isOverLimit ? reservations.slice(displayLimit) : [];

  // A store without any reservation gets the first-reservation story; a
  // filter or a search that finds nothing only says so.
  const isEmpty =
    devEmpty ||
    (devState === "real" && reservationsQuery.data !== undefined && reservations.length === 0);
  const isFirstLoad = devState === "real" && reservationsQuery.data === undefined;
  const isTodayPeriod = period === "today";

  // The search the list on screen answers. While the next search loads, an
  // empty result still names the search it found nothing for, not the one
  // being asked.
  const [settledSearch, setSettledSearch] = useState(search);
  if (!reservationsQuery.isPlaceholderData && settledSearch !== search) setSettledSearch(search);
  const shownSearch = reservationsQuery.isPlaceholderData ? settledSearch : search;

  // The way back from « Aucune réservation »: the search, the filters, or both.
  const renderNoResults = () => (
    <FilteredEmptyState
      title={
        shownSearch ? t("noReservationsForSearch", { search: shownSearch }) : t("noReservations")
      }
      onClearSearch={search ? () => void setListState({ search: null, page: null }) : undefined}
      clearSearchLabel={t("clearSearch")}
      onResetFilters={
        hasReservationListFilters(listState)
          ? () =>
              void setListState({
                status: null,
                period: null,
                paymentMethod: null,
                operation: null,
                page: null,
              })
          : undefined
      }
      resetFiltersLabel={tCalendar("timeline.resetFilters")}
    />
  );

  // The dashboard's empty state and its drawing, then, quietly, the one step
  // that makes the first booking possible: the catalogue.
  const renderEmptyState = () => (
    <div className="space-y-xl">
      <HomeEmptyState
        illustration="reservations"
        title={t("emptyState.title")}
        description={t("emptyState.description")}
        action={
          <Button
            render={<Link href="/dashboard/reservations/new?source=reservations_page" />}
            touch
          >
            <Plus />
            {t("createReservation")}
          </Button>
        }
      />
      <div className="mx-auto flex max-w-lg flex-wrap items-center gap-x-xl gap-y-m edge-t-s border-border/70 pt-l">
        <p className="text-muted-foreground min-w-0 flex-1 text-pretty text-body-m">
          {t("emptyState.tip")}
        </p>
        <Button
          variant="outline"
          render={<Link href="/dashboard/products/new" />}
          className="shrink-0"
        >
          <Plus />
          {t("emptyState.tipLink")}
        </Button>
      </div>
    </div>
  );

  // Phones and tablets always get cards; on a computer the toggle picks cards or table.
  const renderReservations = (items: Reservation[]) => {
    const cards = (
      <ReservationsCardView
        reservations={items}
        currency={currency}
        timezone={timezone}
        returnTo={listReturnTo}
        showTodayOperation={isTodayPeriod}
        loadingAction={loadingAction}
        handleStatusChange={handleStatusChange}
        openRejectDialog={openRejectDialog}
      />
    );

    if (displayMode === "cards") {
      return cards;
    }

    return (
      <>
        <div className="lg:hidden">{cards}</div>
        <div className="hidden lg:block">
          {/* Until the browser's layout is read, its outline: never another layout first. */}
          {tableLayout.layout ? (
            <ReservationsTableView
              reservations={items}
              layout={tableLayout.layout}
              timezone={timezone}
              returnTo={listReturnTo}
              showTodayOperation={isTodayPeriod}
              loadingAction={loadingAction}
              handleStatusChange={handleStatusChange}
              openRejectDialog={openRejectDialog}
            />
          ) : (
            <ReservationTableSkeleton rows={items.length} />
          )}
        </div>
      </>
    );
  };

  return (
    <div
      className={cn(
        isListView
          ? "space-y-xxl"
          : cn(
              // Fills the dashboard content box exactly. The subtracted height
              // mirrors the shell (components/dashboard/dashboard-content-frame.tsx):
              //   mobile — 3.5rem header + the gutter above + the tab bar and
              //            the 0.5rem left below it, so the calendar's last
              //            rows end above the floating tab bar
              //   md+    — 3.5rem header + 3rem wrapper (py-6) + 1rem SidebarInset m-2
              // svh, not dvh: a collapsing URL bar would resize it mid-scroll.
              "flex h-[calc(100svh-var(--dashboard-header-h,3.5rem)-var(--dashboard-gutter)-var(--dashboard-tabbar-h,0px)-0.5rem)] flex-col gap-l overflow-hidden md:h-[calc(100svh-7.5rem)] md:gap-xxl",
              activeView === "calendar" ? "md:min-h-[34rem]" : "min-h-0",
            ),
      )}
    >
      {/* Header — the title block is dropped on mobile, where the topbar
          breadcrumb already names the page and vertical space is scarce. */}
      <ReservationsPageHeading
        actions={
          <>
            {devStatesMenu}
            <ReservationsViewSwitcher view={activeView} onViewChange={handleViewChange} />
            {/* Pushes the actions to the far edge once the title is gone */}
            <div className="flex-1 sm:hidden" />
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => setExportModalOpen(true)}
                      aria-label={tCalendar("export.button")}
                    />
                  }
                >
                  <CalendarSyncIcon className="h-4 w-4" />
                </TooltipTrigger>
                <TooltipContent side="bottom">{tCalendar("export.button")}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      render={<Link href="/dashboard/reservations/archive" />}
                      aria-label={t("archive.open")}
                    />
                  }
                >
                  <Archive className="h-4 w-4" />
                </TooltipTrigger>
                <TooltipContent side="bottom">{t("archive.open")}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <Button
              render={<Link href="/dashboard/reservations/new?source=reservations_page" />}
              aria-label={t("createReservation")}
              /* From md the header's "Nouvelle réservation" is the one creation
                 button, as on every page; two blue buttons for one action read
                 as two actions. Phones have no header button, so it stays. */
              className="max-xl:size-9 max-xl:px-zero md:hidden"
            >
              <Plus className="h-4 w-4" />
              <span className="max-xl:hidden">{t("createReservation")}</span>
            </Button>
          </>
        }
      />

      {/* Limit Banner */}
      {hasLimit && (
        <LimitBanner limitType="reservations" current={limits.current} limit={limits.limit!} />
      )}

      {mountedTimelineViews.has("planning") && (
        <div className={activeView === "planning" ? "contents" : "hidden"}>
          <PlanningTimeline
            products={calendarData.products}
            currency={currency ?? "EUR"}
            storeId={storeId}
          />
        </div>
      )}

      {mountedTimelineViews.has("calendar") && (
        <div className={activeView === "calendar" ? "contents" : "hidden"}>
          <ReservationsCalendarView
            products={calendarData.products}
            currency={currency ?? "EUR"}
            storeHasReservations={storeHasReservations}
            storeId={storeId}
          />
        </div>
      )}

      {activeView === "list" && (
        <>
          {/* Filters */}
          <ReservationsFilters
            counts={counts}
            endSlot={
              <div className="hidden items-center gap-m lg:flex">
                {displayMode === "table" && tableLayout.layout && (
                  <ReservationTableViewMenu
                    layout={tableLayout.layout}
                    isOwnLayout={tableLayout.isOwnLayout}
                    onChange={tableLayout.setLayout}
                    onReset={tableLayout.resetLayout}
                    onSavedAsDefault={tableLayout.adoptStoreDefault}
                  />
                )}
                <ToggleGroup
                  size="lg"
                  value={[displayMode]}
                  onValueChange={(value: string[]) => {
                    const selected = value[0];
                    if (!selected) return;
                    void setDisplayMode(selected as "cards" | "table");
                  }}
                >
                  {/* A table glyph for the table: the list glyph already
                      names the Liste view in the switcher above. */}
                  <ToggleGroupItem value="cards" aria-label={t("displayCards")}>
                    <LayoutGrid className="h-4 w-4" />
                  </ToggleGroupItem>
                  <ToggleGroupItem value="table" aria-label={t("displayTable")}>
                    <Table2 className="h-4 w-4" />
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            }
          />

          {/* Reservations List — a failed load says so before any empty
              state, which would read as "nothing here". */}
          {isError ? (
            <QueryErrorState
              onRetry={() => void reservationsQuery.refetch()}
              isRetrying={reservationsQuery.isRefetching}
            />
          ) : isFirstLoad ? (
            // Nothing read yet for this list (opened from the calendar or the
            // planning): its outline, not an empty page.
            <ReservationListSkeleton display={displayMode} layout={tableLayout.layout} />
          ) : isEmpty ? (
            storeHasReservations ? (
              // Dimmed as the list is while the next search or filter loads.
              <div
                aria-busy={reservationsQuery.isPlaceholderData}
                className={cn(
                  "transition-opacity",
                  reservationsQuery.isPlaceholderData && "opacity-60",
                )}
              >
                {renderNoResults()}
              </div>
            ) : (
              renderEmptyState()
            )
          ) : (
            <>
              {/* The previous page stays on screen while a filter change
                  loads: dimmed, so it does not pass for the new result. */}
              <div
                aria-busy={reservationsQuery.isPlaceholderData}
                className={cn(
                  "transition-opacity",
                  reservationsQuery.isPlaceholderData && "opacity-60",
                )}
              >
                {renderReservations(visibleReservations)}
              </div>

              {/* Blurred Reservations Section */}
              {blurredReservations.length > 0 && (
                <div className="relative">
                  <div className="pointer-events-none opacity-60 blur-sm select-none">
                    {renderReservations(blurredReservations)}
                  </div>
                  <BlurOverlay limitType="reservations" />
                </div>
              )}

              {totalCount !== null && (
                // Reaching for the pagination loads the next page, so « Page
                // suivante » finds it ready.
                <div onPointerEnter={prefetchNextPage} onFocusCapture={prefetchNextPage}>
                  <Pagination
                    page={currentPage}
                    pageSize={currentPageSize}
                    totalCount={totalCount}
                    pageSizes={RESERVATION_PAGE_SIZES}
                    onPageChange={(nextPage) => void setListState({ page: nextPage })}
                    onPageSizeChange={(nextSize) =>
                      // A new size starts again from the first page.
                      void setListState({ pageSize: nextSize, page: null })
                    }
                  />
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Confirm Dialogs */}
      <ReservationConfirmDialogs {...confirmDialogsProps} />

      {/* Export / sync modal (ICS + Google Calendar) */}
      <CalendarExportModal
        open={exportModalOpen}
        onOpenChange={setExportModalOpen}
        storeId={storeId}
      />
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { useQuery } from "@tanstack/react-query";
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
import { CustomersGlassIcon, ProductGlassIcon, ReservationsGlassIcon } from "@louez/ui/icons/glass";
import { cn } from "@louez/utils";

import { Pagination } from "@/components/ui/pagination";
import { DashboardPageEmptyState } from "@/components/dashboard/shared/dashboard-page-empty-state";
import { FilteredEmptyState } from "@/components/dashboard/shared/filtered-empty-state";
import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { BlurOverlay, LimitBanner, UpgradeModal } from "@/components/dashboard/upgrade-modal";
import { createDashboardReturnTo } from "@/lib/dashboard/util.reservation-navigation";
import { reservationsQueries } from "@/lib/queries/reservations.queries";
import type { LimitStatus } from "@/lib/plan-limits";

import { RESERVATION_VIEWS, type ReservationView } from "./calendar/calendar-query";
import { CalendarExportModal } from "./calendar/calendar-export-modal";
import { ReservationsCalendarView } from "./calendar/calendar-view";
import { PlanningTimeline } from "./calendar/planning-timeline";
import type { Product as CalendarProduct } from "./calendar/types";
import { ReservationConfirmDialogs, useReservationActions } from "./reservations-actions";
import { ReservationsCardView } from "./reservations-card-view";
import {
  RESERVATION_LIST_FILTER_KEYS,
  ReservationsFilters,
  hasReservationListFilters,
} from "./reservations-filters";
import { ReservationsTableView } from "./reservations-table-view";
import { ReservationsPageHeading } from "./reservations-page-heading";
import { ReservationsViewSwitcher } from "./reservations-view-switcher";
import type {
  Reservation,
  ReservationCounts,
  ReservationsPage,
  SortDirection,
  SortField,
} from "./reservations-types";

const RESERVATION_PAGE_SIZES = [10, 25, 50] as const;

interface ReservationsPageContentProps {
  view: ReservationView;
  restorePreferredView: boolean;
  currentStatus?: string;
  currentPeriod?: string;
  currentPaymentMethod?: string;
  initialData?: ReservationsPage;
  calendarData: {
    products: CalendarProduct[];
  };
  storeHasReservations: boolean;
  storeId: string;
  limits: LimitStatus;
  planSlug: string;
  currency?: string;
  timezone?: string;
}

export function ReservationsPageContent({
  view,
  restorePreferredView,
  currentStatus,
  currentPeriod,
  currentPaymentMethod,
  initialData,
  calendarData,
  storeHasReservations,
  storeId,
  limits,
  planSlug,
  currency,
  timezone,
}: ReservationsPageContentProps) {
  const t = useTranslations("dashboard.reservations");
  const tCalendar = useTranslations("dashboard.calendar");
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [mountedTimelineViews, setMountedTimelineViews] = useState<
    Set<Exclude<ReservationView, "list">>
  >(() => (view === "list" ? new Set() : new Set([view])));
  const searchParams = useSearchParams();
  const router = useRouter();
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

  // Read URL params
  const status = searchParams.get("status") || currentStatus || undefined;
  const period = searchParams.get("period") || currentPeriod || undefined;
  const operation = searchParams.get("operation") || undefined;
  const paymentMethod = searchParams.get("paymentMethod") || currentPaymentMethod || undefined;
  const search = searchParams.get("search") || undefined;
  const sortParam = searchParams.get("sort") as SortField | null;
  const sortDirectionParam = searchParams.get("sortDirection") as SortDirection | null;
  const pageParam = searchParams.get("page");
  const pageSizeParam = searchParams.get("pageSize");

  const currentSort = sortParam || undefined;
  const currentSortDirection = sortDirectionParam || "desc";
  const currentPage = pageParam ? parseInt(pageParam, 10) : 1;
  const currentPageSize = pageSizeParam ? parseInt(pageSizeParam, 10) : 25;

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

  // Actions hook
  const { loadingAction, handleStatusChange, openRejectDialog, confirmDialogsProps } =
    useReservationActions();

  // Sort handler
  const handleSortChange = useCallback(
    (field: SortField) => {
      const params = new URLSearchParams(searchParams.toString());
      if (currentSort === field) {
        // Toggle direction
        const newDir = currentSortDirection === "desc" ? "asc" : "desc";
        params.set("sort", field);
        params.set("sortDirection", newDir);
      } else {
        params.set("sort", field);
        params.set("sortDirection", "desc");
      }
      params.delete("page"); // reset page on sort change
      router.push(`/dashboard/reservations?${params.toString()}`);
    },
    [searchParams, currentSort, currentSortDirection, router],
  );

  // Page and size live in the URL: the default size (25) and page 1 stay out of it.
  const updatePaginationParams = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value === null) params.delete(key);
        else params.set(key, value);
      }
      router.push(`/dashboard/reservations?${params.toString()}`);
    },
    [searchParams, router],
  );

  const reservationsQuery = useQuery({
    // The daily list: an archived reservation is in the archive's own page.
    ...reservationsQueries.list({
      archived: "exclude",
      status:
        status === "all" ||
        status === "pending" ||
        status === "confirmed" ||
        status === "ongoing" ||
        status === "completed" ||
        status === "cancelled" ||
        status === "rejected" ||
        status === "quote"
          ? status
          : undefined,
      period:
        period === "today" || period === "week" || period === "month" || period === "overdue"
          ? period
          : undefined,
      operation: operation === "departure" || operation === "return" ? operation : undefined,
      paymentMethod:
        paymentMethod === "stripe" ||
        paymentMethod === "cash" ||
        paymentMethod === "card" ||
        paymentMethod === "transfer" ||
        paymentMethod === "check" ||
        paymentMethod === "other"
          ? paymentMethod
          : undefined,
      search: search || undefined,
      sort: currentSort,
      sortDirection: currentSortDirection as "asc" | "desc",
      page: currentPage,
      limit: currentPageSize,
    }),
    initialData,
    placeholderData: (previousData) => previousData,
  });

  const reservations = reservationsQuery.data?.items ?? [];
  const counts: ReservationCounts = reservationsQuery.data?.counts ?? {
    all: 0,
    pending: 0,
    confirmed: 0,
    ongoing: 0,
    completed: 0,
    cancelled: 0,
    quote: 0,
  };
  const totalCount = reservationsQuery.data?.totalCount ?? null;

  // Determine which reservations to show vs blur
  const displayLimit = limits.limit;
  const hasLimit = displayLimit !== null;
  const isOverLimit = limits.isOverLimit;

  const visibleReservations =
    hasLimit && isOverLimit ? reservations.slice(0, displayLimit) : reservations;
  const blurredReservations = hasLimit && isOverLimit ? reservations.slice(displayLimit) : [];

  // A store without any reservation gets the first-reservation story; a
  // filter or a search that finds nothing only says so.
  const isEmpty = reservationsQuery.data !== undefined && reservations.length === 0;
  const isTodayPeriod = period === "today";

  const removeParams = (keys: readonly string[]) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const key of [...keys, "page"]) params.delete(key);
    const query = params.toString();
    router.push(query ? `/dashboard/reservations?${query}` : "/dashboard/reservations");
  };

  // The way back from « Aucune réservation »: the search, the filters, or both.
  const renderNoResults = () => (
    <FilteredEmptyState
      title={search ? t("noReservationsForSearch", { search }) : t("noReservations")}
      onClearSearch={search ? () => removeParams(["search"]) : undefined}
      clearSearchLabel={t("clearSearch")}
      onResetFilters={
        hasReservationListFilters(searchParams)
          ? () => removeParams(RESERVATION_LIST_FILTER_KEYS)
          : undefined
      }
      resetFiltersLabel={tCalendar("timeline.resetFilters")}
    />
  );

  const renderEmptyState = () => (
    <DashboardPageEmptyState
      illustration={{
        main: ReservationsGlassIcon,
        companions: [ProductGlassIcon, CustomersGlassIcon],
      }}
      title={t("emptyState.title")}
      description={t("emptyState.description")}
      actions={
        <Button
          size="lg"
          render={<Link href="/dashboard/reservations/new?source=reservations_page" />}
        >
          <Plus />
          {t("createReservation")}
        </Button>
      }
      tip={
        <p className="flex flex-wrap items-center gap-x-l gap-y-xs">
          <span className="flex-1">{t("emptyState.tip")}</span>
          <Link href="/dashboard/products/new" className="text-primary font-heavy hover:underline">
            {t("emptyState.tipLink")}
          </Link>
        </p>
      }
    />
  );

  // Mobile always gets cards; on desktop the toggle picks cards or table.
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
        <div className="sm:hidden">{cards}</div>
        <div className="hidden sm:block">
          <ReservationsTableView
            reservations={items}
            currency={currency}
            timezone={timezone}
            returnTo={listReturnTo}
            showTodayOperation={isTodayPeriod}
            currentSort={currentSort}
            currentSortDirection={currentSortDirection}
            onSortChange={handleSortChange}
            loadingAction={loadingAction}
            handleStatusChange={handleStatusChange}
            openRejectDialog={openRejectDialog}
          />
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
              // mirrors the shell in app/(dashboard)/dashboard/layout.tsx:
              //   mobile — 3.5rem header + 1.5rem wrapper (py-4 pb-2)
              //   md+    — 3.5rem header + 3rem wrapper (py-6) + 1rem SidebarInset m-2
              // svh, not dvh: the shell root is h-svh, so dvh would overflow it
              // on mobile browsers whose URL bar collapses.
              "flex h-[calc(100svh-5rem)] flex-col gap-l overflow-hidden md:h-[calc(100svh-7.5rem)] md:gap-xxl",
              activeView === "calendar" ? "min-h-[34rem]" : "min-h-0",
            ),
      )}
    >
      {/* Header — the title block is dropped on mobile, where the topbar
          breadcrumb already names the page and vertical space is scarce. */}
      <ReservationsPageHeading
        actions={
          <>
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
        <LimitBanner
          limitType="reservations"
          current={limits.current}
          limit={limits.limit!}
          currentPlan={planSlug}
          onUpgradeClick={() => setShowUpgradeModal(true)}
        />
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
            currentStatus={status}
            currentPeriod={period}
            currentPaymentMethod={paymentMethod}
            endSlot={
              <div className="hidden sm:block">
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
          {reservationsQuery.isError ? (
            <QueryErrorState
              onRetry={() => void reservationsQuery.refetch()}
              isRetrying={reservationsQuery.isRefetching}
            />
          ) : isEmpty ? (
            storeHasReservations ? (
              renderNoResults()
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
                  <BlurOverlay
                    limitType="reservations"
                    currentPlan={planSlug}
                    onUpgradeClick={() => setShowUpgradeModal(true)}
                  />
                </div>
              )}

              {totalCount !== null && (
                <Pagination
                  page={currentPage}
                  pageSize={currentPageSize}
                  totalCount={totalCount}
                  pageSizes={RESERVATION_PAGE_SIZES}
                  onPageChange={(nextPage) =>
                    updatePaginationParams({ page: nextPage > 1 ? String(nextPage) : null })
                  }
                  onPageSizeChange={(nextSize) =>
                    // A new size starts again from the first page.
                    updatePaginationParams({
                      pageSize: nextSize !== 25 ? String(nextSize) : null,
                      page: null,
                    })
                  }
                />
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

      {/* Upgrade Modal */}
      <UpgradeModal
        open={showUpgradeModal}
        onOpenChange={setShowUpgradeModal}
        limitType="reservations"
        currentCount={limits.current}
        limit={limits.limit || 10}
        currentPlan={planSlug}
      />
    </div>
  );
}

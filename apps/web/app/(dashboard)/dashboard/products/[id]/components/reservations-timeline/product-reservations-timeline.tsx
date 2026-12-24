"use client";

import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, UIEvent } from "react";

import { useRouter } from "next/navigation";

import { matchQuery, useQueryClient } from "@tanstack/react-query";
import { Wrench } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { parseAsArrayOf, parseAsStringLiteral, useQueryStates } from "nuqs";

import { Alert, AlertDescription, Button, Skeleton, Spinner } from "@louez/ui";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { buildStoreDate, cn, toCalendarDay } from "@louez/utils";
import type { StockKind } from "@louez/types";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";
import { useStoreTimezone } from "@/contexts/store-context";

import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { productsQueries } from "@/lib/queries/products.queries";
import { formatWrittenDate } from "@/lib/utils/store-date";

import type {
  ProductTimelineData,
  ProductTimelineDowntime,
  ProductTimelineReservation,
} from "./types";
import {
  DEFAULT_VISIBLE_STATUSES,
  RESERVATION_STATUSES,
} from "@/app/(dashboard)/dashboard/reservations/calendar/calendar-query";
import {
  hasCustomStatusSelection,
  TimelineFiltersDrawer,
  TimelineNav,
  TimelineRangeSelect,
  TimelineResetFiltersButton,
  TimelineStatusFilterPopover,
} from "@/app/(dashboard)/dashboard/reservations/calendar/timeline-controls";
import { TimelineDateJumpDrawer } from "@/app/(dashboard)/dashboard/reservations/calendar/timeline-date-jump-drawer";
import { skeletonBarAt } from "@/app/(dashboard)/dashboard/reservations/calendar/timeline-skeleton";
import {
  getTimelineStatus,
  TimelineReservationBar,
} from "@/components/dashboard/reservations-timeline/timeline-reservation-bar";
import {
  type TimelineLane,
  addDays,
  computeDailyAvailability,
  computeMonthSegments,
  diffInDays,
  getMondayOf,
  isWeekend,
  placeDowntimes,
  placeReservations,
  stackReservations,
  startOfDay,
} from "@/components/dashboard/reservations-timeline/timeline-utils";

// =============================================================================
// Constants
// =============================================================================

const TIMELINE_ZOOMS = ["week", "twoWeeks", "month"] as const;
type TimelineZoom = (typeof TIMELINE_ZOOMS)[number];

const DAY_WIDTHS: Record<TimelineZoom, number> = {
  week: 96,
  twoWeeks: 60,
  month: 38,
};

/** Narrower columns so a phone viewport still shows a useful span of days */
const MOBILE_DAY_WIDTHS: Record<TimelineZoom, number> = {
  week: 54,
  twoWeeks: 38,
  month: 26,
};

/** Left label column — unit identifiers need more room than slot numbers */
const UNIT_COLUMN_WIDTHS = { tracked: 132, untracked: 84 };
const MOBILE_UNIT_COLUMN_WIDTHS = { tracked: 92, untracked: 60 };

/** Days scrolled per arrow click */
const NAV_DAYS: Record<TimelineZoom, number> = {
  week: 7,
  twoWeeks: 14,
  month: 30,
};

/** The statuses and their noise-reducing default, as on the reservations page. */
const ALL_STATUSES = RESERVATION_STATUSES;

const MONTH_ROW_HEIGHT = 26;
const DAY_ROW_HEIGHT = 42;
const AVAILABILITY_ROW_HEIGHT = 22;
const ROW_HEIGHT = 44;
const BAR_HEIGHT = 30;
const MAX_BODY_HEIGHT = 440;

/**
 * Simple-stock products with more stock than this switch to an aggregated view:
 * reservations are stacked into as few rows as needed instead of one lane per
 * unit (200 chairs should not render 200 rows).
 */
const AGGREGATE_THRESHOLD = 12;
/** Minimum rows in aggregated mode so there's room to drag-create */
const MIN_AGGREGATE_ROWS = 2;

/** Prefilled times for drag-created reservations */
const DRAG_CREATE_START_TIME = "09:00";
const DRAG_CREATE_END_TIME = "18:00";
/** Prevent a click or tiny pointer jitter from starting a reservation */
const DRAG_START_THRESHOLD_PX = 4;

/** Days loaded initially before today (Monday aligned) */
const INITIAL_PAST_DAYS = 28;
const INITIAL_DAYS_COUNT = 84;
/** Days added per infinite-scroll extension (multiple of 7 keeps Monday alignment) */
const EXTEND_CHUNK_DAYS = 28;
/** Distance from an edge (px) that triggers an extension */
const EXTEND_THRESHOLD_PX = 320;
/** Hard cap on the loaded window to keep the DOM bounded */
const MAX_DAYS_COUNT = 560;
/** Widest window one timeline request reads (the API takes 400 days at most). */
const FETCH_CHUNK_DAYS = 360;

/** A date range cut into windows the API takes, a jump far away included. */
function splitRange(start: Date, end: Date): Array<[Date, Date]> {
  const chunks: Array<[Date, Date]> = [];
  let from = start;
  while (from < end) {
    const to = new Date(Math.min(end.getTime(), addDays(from, FETCH_CHUNK_DAYS).getTime()));
    chunks.push([from, to]);
    from = to;
  }
  return chunks.length > 0 ? chunks : [[start, end]];
}

// =============================================================================
// Component
// =============================================================================

interface TimelineRow {
  key: string;
  /** Null in aggregated mode (stacked rows have no unit identity) */
  label: string | null;
}

interface DragSelection {
  rowIndex: number;
  startIndex: number;
  endIndex: number;
}

interface DragAnchor {
  rowIndex: number;
  dayIndex: number;
  clientX: number;
  clientY: number;
}

interface ProductReservationsTimelineProps {
  productId: string;
  currency: string;
  trackUnits: boolean;
  stockKind: StockKind;
  /** Active tracked units (empty for simple-quantity products) */
  units: { id: string; identifier: string }[];
  /** Stock quantity for simple-quantity products */
  quantity: number;
  /** Supplied reservations and downtimes replace the fetch: the timeline shows these only. */
  data?: ProductTimelineData;
  onOpenReservation?: (id: string) => void;
  getReservationHref?: (id: string) => string;
  readOnly?: boolean;
  /** Drag-to-create on empty days; off for a product that cannot be booked (archived). */
  canCreate?: boolean;
  persistFilters?: boolean;
  initialDate?: Date;
  /** Before the toolbar's controls: the Liste | Calendrier | Planning switch. */
  toolbarStart?: ReactNode;
  /** At the end of the toolbar, after the filters. */
  toolbarEnd?: ReactNode;
  /**
   * The product page: the planning reaches the bottom of the screen when there
   * is room (the day columns run on under the last unit); when there is not,
   * it keeps the height its rows need (up to its cap) and the page scrolls.
   */
  fillViewport?: boolean;
}

export function ProductReservationsTimeline({
  productId,
  currency,
  trackUnits,
  stockKind,
  units,
  quantity,
  data,
  onOpenReservation,
  getReservationHref,
  readOnly = false,
  canCreate = true,
  persistFilters = true,
  initialDate,
  toolbarStart,
  toolbarEnd,
  fillViewport = false,
}: ProductReservationsTimelineProps) {
  const isCreateEnabled = !readOnly && canCreate;
  const t = useTranslations("dashboard.products.detail.reservations.timeline");
  const tDowntime = useTranslations("dashboard.inventory.downtimeReasons");
  const tErrors = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const timezone = useStoreTimezone();
  const getToday = () => toCalendarDay(initialDate ?? new Date(), timezone);

  // ---------------------------------------------------------------------------
  // URL-persisted view state (zoom + status filter) — shareable links
  // ---------------------------------------------------------------------------

  const [urlState, setUrlState] = useQueryStates(
    {
      resaZoom: parseAsStringLiteral(TIMELINE_ZOOMS).withDefault("week"),
      resaStatus: parseAsArrayOf(parseAsStringLiteral(ALL_STATUSES)).withDefault(
        DEFAULT_VISIBLE_STATUSES,
      ),
    },
    { history: "replace" },
  );

  const [localState, setLocalState] = useState<{
    resaZoom: TimelineZoom;
    resaStatus: (typeof ALL_STATUSES)[number][];
  }>({ resaZoom: "week", resaStatus: DEFAULT_VISIBLE_STATUSES });
  const filterState = persistFilters ? urlState : localState;
  const updateFilters = (next: Partial<typeof localState>) => {
    if (persistFilters) void setUrlState(next);
    else setLocalState((current) => ({ ...current, ...next }));
  };
  const zoom = filterState.resaZoom;
  const isMobile = useIsMobile();
  const dayWidth = (isMobile ? MOBILE_DAY_WIDTHS : DAY_WIDTHS)[zoom];

  const hiddenStatuses = useMemo(
    () =>
      new Set<string>(ALL_STATUSES.filter((status) => !filterState.resaStatus.includes(status))),
    [filterState.resaStatus],
  );

  // Keep canonical status order so nuqs' clearOnDefault recognizes the
  // default set and drops the param from the URL.
  const setVisibleStatuses = (visible: Set<string>) => {
    updateFilters({
      resaStatus: ALL_STATUSES.filter((status) => visible.has(status)),
    });
  };

  const hasCustomStatuses = hasCustomStatusSelection(filterState.resaStatus);
  const resetStatuses = () => setVisibleStatuses(new Set(DEFAULT_VISIBLE_STATUSES));

  const toggleStatus = (status: string) => {
    const visible = new Set<string>(filterState.resaStatus);
    if (visible.has(status)) {
      visible.delete(status);
    } else {
      visible.add(status);
    }
    setVisibleStatuses(visible);
  };

  // ---------------------------------------------------------------------------
  // Window state (infinite horizontal scroll)
  // ---------------------------------------------------------------------------

  const [windowStart, setWindowStart] = useState(() =>
    getMondayOf(addDays(getToday(), -INITIAL_PAST_DAYS)),
  );
  const [daysCount, setDaysCount] = useState(INITIAL_DAYS_COUNT);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef<number | null>(null);
  const pendingPrependRef = useRef(0);
  const appendLockRef = useRef(false);
  const zoomAnchorRef = useRef<number | null>(null);
  const didInitialScrollRef = useRef(false);
  const centeredForMobileRef = useRef(false);
  /** Date the viewport centers on when the window is (re)built */
  const anchorDateRef = useRef(getToday());

  // ---------------------------------------------------------------------------
  // Data
  // ---------------------------------------------------------------------------

  const [reservationsById, setReservationsById] = useState<Map<string, ProductTimelineReservation>>(
    () => new Map(data?.reservations.map((reservation) => [reservation.id, reservation])),
  );
  const [downtimesById, setDowntimesById] = useState<Map<string, ProductTimelineDowntime>>(
    () => new Map(data?.downtimes.map((downtime) => [downtime.id, downtime])),
  );
  const [isFetching, setIsFetching] = useState(!data);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(Boolean(data));
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const coverageRef = useRef<{ start: number; end: number } | null>(null);
  const pendingFetchesRef = useRef(0);

  // The timeline reads its windows imperatively, so nothing refetches them when
  // a mutation (a downtime declared or closed, a unit retired, a booking
  // changed) invalidates the products domain: read the whole window again.
  useEffect(() => {
    if (data) return;
    // Every window of this product's timeline, whatever its dates.
    const timelineKey = orpc.dashboard.products.getReservationTimeline.key({
      input: { id: productId },
    });
    return queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type !== "updated" ||
        event.action.type !== "invalidate" ||
        !matchQuery({ queryKey: timelineKey }, event.query)
      ) {
        return;
      }
      coverageRef.current = null;
      setRetryToken((token) => token + 1);
    });
  }, [data, productId, queryClient]);

  // NOTE: no cleanup/cancellation here on purpose. Coverage is claimed before
  // fetching so overlapping effect runs don't refetch the same range; if a run
  // discarded its results on re-render (infinite-scroll extension, StrictMode
  // double-mount), the range would stay claimed but empty forever. Merging is
  // idempotent (Maps keyed by id), so late results are always safe to apply.
  useEffect(() => {
    if (data) return;
    const winStart = buildStoreDate(windowStart, "00:00", timezone);
    const nextDay = buildStoreDate(addDays(windowStart, daysCount), "00:00", timezone);
    const winEnd = new Date(nextDay.getTime() - 1);

    const coverage = coverageRef.current;
    // Nothing covered yet: this read is the whole window and replaces what
    // the timeline shows (a refresh drops what no longer exists).
    const isFullRead = !coverage;
    const gaps: Array<[Date, Date]> = [];

    if (!coverage) {
      gaps.push([winStart, winEnd]);
    } else {
      if (winStart.getTime() < coverage.start) {
        gaps.push([winStart, new Date(coverage.start)]);
      }
      if (winEnd.getTime() > coverage.end) {
        gaps.push([new Date(coverage.end), winEnd]);
      }
    }

    if (gaps.length === 0) return;

    // Claimed before fetching; rolled back on failure so a retry refetches.
    const previousCoverage = coverage;
    coverageRef.current = {
      start: Math.min(winStart.getTime(), coverage?.start ?? Infinity),
      end: Math.max(winEnd.getTime(), coverage?.end ?? -Infinity),
    };

    pendingFetchesRef.current += 1;
    setIsFetching(true);
    setError(null);

    void Promise.all(
      gaps.flatMap(([start, end]) =>
        splitRange(start, end).map(([from, to]) =>
          queryClient.fetchQuery(productsQueries.reservationTimeline({ id: productId, from, to })),
        ),
      ),
    )
      .then((results) => {
        setReservationsById((previous) => {
          const next = new Map(isFullRead ? [] : previous);
          for (const result of results) {
            for (const reservation of result.reservations) {
              next.set(reservation.id, reservation);
            }
          }
          return next;
        });
        setDowntimesById((previous) => {
          const next = new Map(isFullRead ? [] : previous);
          for (const result of results) {
            for (const downtime of result.downtimes) {
              next.set(downtime.id, downtime);
            }
          }
          return next;
        });
        setHasLoadedOnce(true);
      })
      .catch((failure: unknown) => {
        coverageRef.current = previousCoverage;
        const key = apiErrorKey(failure);
        setError(key ? `errors.${key}` : "errors.generic");
      })
      .finally(() => {
        pendingFetchesRef.current -= 1;
        if (pendingFetchesRef.current === 0) setIsFetching(false);
      });
  }, [data, productId, windowStart, daysCount, timezone, retryToken, queryClient]);

  // ---------------------------------------------------------------------------
  // Derived layout data
  // ---------------------------------------------------------------------------

  /** Unlimited and high-quantity simple stock render stacked, not one lane per unit. */
  const isUntrackedStock = stockKind === "untracked";
  const isAggregated = isUntrackedStock || (!trackUnits && quantity > AGGREGATE_THRESHOLD);

  const lanes = useMemo((): TimelineLane[] => {
    if (trackUnits) {
      return units.map((unit) => ({
        key: unit.id,
        unitId: unit.id,
        label: unit.identifier,
      }));
    }

    if (isAggregated) return [];

    return Array.from({ length: Math.max(1, quantity) }, (_, index) => ({
      key: `slot-${index}`,
      unitId: null,
      label: `#${index + 1}`,
    }));
  }, [trackUnits, units, quantity, isAggregated]);

  const totalUnits = trackUnits ? lanes.length : Math.max(1, quantity);
  const headerHeight =
    MONTH_ROW_HEIGHT + DAY_ROW_HEIGHT + (isUntrackedStock ? 0 : AVAILABILITY_ROW_HEIGHT);
  const unitColumnWidth = (isMobile ? MOBILE_UNIT_COLUMN_WIDTHS : UNIT_COLUMN_WIDTHS)[
    trackUnits ? "tracked" : "untracked"
  ];

  const days = useMemo(
    () => Array.from({ length: daysCount }, (_, index) => addDays(windowStart, index)),
    [windowStart, daysCount],
  );

  const allReservations = useMemo(() => Array.from(reservationsById.values()), [reservationsById]);

  const visibleReservations = useMemo(
    () =>
      allReservations.filter(
        (reservation) => !hiddenStatuses.has(getTimelineStatus(reservation.status)),
      ),
    [allReservations, hiddenStatuses],
  );

  const placedDowntimes = useMemo(
    () =>
      placeDowntimes({
        downtimes: Array.from(downtimesById.values()),
        lanes,
        windowStart,
        daysCount,
        timezone,
      }),
    [downtimesById, lanes, windowStart, daysCount, timezone],
  );

  const { placedReservations, rows } = useMemo((): {
    placedReservations: ReturnType<typeof placeReservations>;
    rows: TimelineRow[];
  } => {
    if (isAggregated) {
      const { placed, laneCount } = stackReservations({
        reservations: visibleReservations,
        windowStart,
        timezone,
      });
      const rowCount = Math.max(laneCount, MIN_AGGREGATE_ROWS);
      return {
        placedReservations: placed,
        rows: Array.from({ length: rowCount }, (_, index) => ({
          key: `stack-${index}`,
          label: null,
        })),
      };
    }

    return {
      placedReservations: placeReservations({
        reservations: visibleReservations,
        lanes,
        placedDowntimes,
        windowStart,
        timezone,
      }),
      rows: lanes.map((lane) => ({ key: lane.key, label: lane.label })),
    };
  }, [isAggregated, visibleReservations, lanes, placedDowntimes, windowStart, timezone]);

  // Availability always reflects real stock pressure (independent of the
  // status filter): blocking reservations + downtimes.
  const availability = useMemo(
    () =>
      computeDailyAvailability({
        reservations: allReservations,
        placedDowntimes,
        totalUnits,
        windowStart,
        daysCount,
        timezone,
      }),
    [allReservations, placedDowntimes, totalUnits, windowStart, daysCount, timezone],
  );

  const monthSegments = useMemo(
    () => computeMonthSegments(windowStart, daysCount),
    [windowStart, daysCount],
  );

  const todayIndex = diffInDays(windowStart, getToday());

  const monthFormatter = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }),
    [locale],
  );
  const dayNameFormatter = useMemo(
    () => new Intl.DateTimeFormat(locale, { weekday: "short" }),
    [locale],
  );

  const formatMonthLabel = (date: Date) => {
    const label = monthFormatter.format(date);
    return label.charAt(0).toUpperCase() + label.slice(1);
  };

  const [visibleMonthLabel, setVisibleMonthLabel] = useState(() =>
    formatMonthLabel(getToday()),
  );
  const [visibleDate, setVisibleDate] = useState(getToday);
  const [leftmostVisibleDayIndex, setLeftmostVisibleDayIndex] = useState(0);
  const [rightmostVisibleDayIndex, setRightmostVisibleDayIndex] = useState(0);

  // ---------------------------------------------------------------------------
  // Scrolling: initial position, label sync, infinite extension
  // ---------------------------------------------------------------------------

  const updateVisibleViewport = (element: HTMLDivElement) => {
    const leftmostIndex = Math.max(
      0,
      Math.min(daysCount - 1, Math.floor(element.scrollLeft / dayWidth)),
    );
    const centerOffset = element.scrollLeft + (element.clientWidth - unitColumnWidth) / 2;
    const index = Math.max(0, Math.min(daysCount - 1, Math.floor(centerOffset / dayWidth)));
    const centeredDate = addDays(windowStart, index);
    const label = formatMonthLabel(centeredDate);
    setLeftmostVisibleDayIndex((previous) =>
      previous === leftmostIndex ? previous : leftmostIndex,
    );
    const rightmostIndex = Math.max(
      leftmostIndex,
      Math.min(
        daysCount - 1,
        Math.ceil((element.scrollLeft + element.clientWidth - unitColumnWidth) / dayWidth) - 1,
      ),
    );
    setRightmostVisibleDayIndex((previous) =>
      previous === rightmostIndex ? previous : rightmostIndex,
    );
    setVisibleDate((previous) =>
      previous.getTime() === centeredDate.getTime() ? previous : centeredDate,
    );
    setVisibleMonthLabel((previous) => (previous === label ? previous : label));
  };

  // Center the anchor date on mount, after a window reset (`goToDate` landing
  // outside the loaded range), and when the day width swaps with the viewport —
  // `useIsMobile` only resolves after hydration, so keeping the old scrollLeft
  // would leave the timeline parked on an arbitrary date.
  useLayoutEffect(() => {
    const element = scrollerRef.current;
    if (!element) return;

    // The day width swaps once `useIsMobile` resolves — recenter rather than
    // keep a scrollLeft that now points somewhere else.
    if (centeredForMobileRef.current !== isMobile) {
      centeredForMobileRef.current = isMobile;
      didInitialScrollRef.current = false;
    }
    if (didInitialScrollRef.current) return;
    didInitialScrollRef.current = true;

    const anchorIndex = diffInDays(windowStart, anchorDateRef.current);
    const target =
      anchorIndex * dayWidth - Math.max(0, (element.clientWidth - unitColumnWidth) / 3);
    element.scrollLeft = Math.max(0, target);
    updateVisibleViewport(element);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [windowStart, isMobile]);

  // Compensate scroll position after prepending days
  useLayoutEffect(() => {
    const element = scrollerRef.current;
    if (!element || pendingPrependRef.current === 0) return;
    element.scrollLeft += pendingPrependRef.current * dayWidth;
    pendingPrependRef.current = 0;
    updateVisibleViewport(element);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [windowStart]);

  // Keep the leftmost visible day stable across zoom changes
  useLayoutEffect(() => {
    const element = scrollerRef.current;
    if (!element || zoomAnchorRef.current === null) return;
    element.scrollLeft = zoomAnchorRef.current * dayWidth;
    zoomAnchorRef.current = null;
    updateVisibleViewport(element);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);

  useEffect(() => {
    appendLockRef.current = false;
  }, [daysCount]);

  useEffect(
    () => () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    },
    [],
  );

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    if (scrollRafRef.current !== null) return;

    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      updateVisibleViewport(element);

      if (daysCount >= MAX_DAYS_COUNT) return;

      const maxScrollLeft = element.scrollWidth - element.clientWidth;

      if (element.scrollLeft < EXTEND_THRESHOLD_PX && pendingPrependRef.current === 0) {
        pendingPrependRef.current = EXTEND_CHUNK_DAYS;
        setWindowStart((previous) => addDays(previous, -EXTEND_CHUNK_DAYS));
        setDaysCount((previous) => previous + EXTEND_CHUNK_DAYS);
      } else if (
        maxScrollLeft - element.scrollLeft < EXTEND_THRESHOLD_PX &&
        !appendLockRef.current
      ) {
        appendLockRef.current = true;
        setDaysCount((previous) => previous + EXTEND_CHUNK_DAYS);
      }
    });
  };

  const scrollByDays = (dayCount: number) => {
    scrollerRef.current?.scrollBy({
      left: dayCount * dayWidth,
      behavior: "smooth",
    });
  };

  const goToDate = (date: Date) => {
    const element = scrollerRef.current;
    const targetDate = startOfDay(date);
    const targetIndex = diffInDays(windowStart, targetDate);
    anchorDateRef.current = targetDate;

    if (element && targetIndex >= 0 && targetIndex < daysCount) {
      const target =
        targetIndex * dayWidth - Math.max(0, (element.clientWidth - unitColumnWidth) / 3);
      element.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
      return;
    }

    // The chosen date fell outside the loaded window — rebuild it around the
    // target so the fetch effect covers the new range.
    coverageRef.current = null;
    setReservationsById(new Map());
    setDowntimesById(new Map());
    setHasLoadedOnce(false);
    setIsFetching(true);
    didInitialScrollRef.current = false;
    setWindowStart(getMondayOf(addDays(targetDate, -INITIAL_PAST_DAYS)));
    setDaysCount(INITIAL_DAYS_COUNT);
  };

  const goToToday = () => goToDate(getToday());

  const handleZoomChange = (value: string | null) => {
    if (value === null) return;
    const element = scrollerRef.current;
    if (element) {
      zoomAnchorRef.current = element.scrollLeft / dayWidth;
    }
    const nextZoom = TIMELINE_ZOOMS.find((zoom) => zoom === value);
    if (nextZoom) updateFilters({ resaZoom: nextZoom });
  };

  // ---------------------------------------------------------------------------
  // Drag-to-create (mouse only — touch keeps native scrolling)
  // ---------------------------------------------------------------------------

  const [dragSelection, setDragSelection] = useState<DragSelection | null>(null);
  const dragSelectionRef = useRef<DragSelection | null>(null);
  const dragAnchorRef = useRef<DragAnchor | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || dragAnchorRef.current === null) return;

      event.preventDefault();
      dragAnchorRef.current = null;
      dragSelectionRef.current = null;
      setDragSelection(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const dayIndexFromPointer = (event: ReactPointerEvent<HTMLDivElement>): number => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    return Math.max(0, Math.min(daysCount - 1, Math.floor(x / dayWidth)));
  };

  const handleLanePointerDown = (rowIndex: number, event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    // Ignore presses on reservation bars — those are links.
    if ((event.target as HTMLElement).closest("a")) return;

    const index = dayIndexFromPointer(event);
    dragAnchorRef.current = {
      rowIndex,
      dayIndex: index,
      clientX: event.clientX,
      clientY: event.clientY,
    };
    dragSelectionRef.current = null;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleLanePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const anchor = dragAnchorRef.current;
    if (!anchor) return;

    const distance = Math.hypot(event.clientX - anchor.clientX, event.clientY - anchor.clientY);
    if (dragSelectionRef.current === null && distance < DRAG_START_THRESHOLD_PX) return;

    const index = dayIndexFromPointer(event);
    const selection = {
      rowIndex: anchor.rowIndex,
      startIndex: Math.min(anchor.dayIndex, index),
      endIndex: Math.max(anchor.dayIndex, index),
    };
    dragSelectionRef.current = selection;
    setDragSelection(selection);
  };

  const handleLanePointerUp = () => {
    const selection = dragSelectionRef.current;
    dragAnchorRef.current = null;
    dragSelectionRef.current = null;
    setDragSelection(null);
    if (!selection) return;

    const start = buildStoreDate(
      addDays(windowStart, selection.startIndex),
      DRAG_CREATE_START_TIME,
      timezone,
    );
    const end = buildStoreDate(
      addDays(windowStart, selection.endIndex),
      DRAG_CREATE_END_TIME,
      timezone,
    );

    const params = new URLSearchParams({
      source: "product_timeline",
      productId,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    });
    router.push(`/dashboard/reservations/new?${params.toString()}`);
  };

  const handleLanePointerCancel = () => {
    dragAnchorRef.current = null;
    dragSelectionRef.current = null;
    setDragSelection(null);
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const hasNoUnits = trackUnits && lanes.length === 0;
  // Before any early return: hooks run in the same order on every render
  // (retiring the last unit, or reinstating one, flips `hasNoUnits`). The
  // planning's scroller only exists with units, so measuring waits for them.
  const viewportHeight = useViewportFill(scrollerRef, fillViewport && !hasNoUnits);

  if (hasNoUnits) {
    return (
      <HomeEmptyState
        illustration="planning"
        title={t("noUnits")}
        description={t("noUnitsDescription")}
      />
    );
  }

  const timelineWidth = daysCount * dayWidth;
  const bodyHeight = rows.length * ROW_HEIGHT;
  const naturalHeight = headerHeight + bodyHeight;
  const cappedHeight = Math.min(naturalHeight, headerHeight + MAX_BODY_HEIGHT);
  // Room for all of it: down to the bottom. Not enough: what the rows need,
  // within the cap — never squeezed into what happens to be left.
  const scrollerHeight =
    viewportHeight === null
      ? null
      : naturalHeight <= viewportHeight
        ? viewportHeight
        : Math.max(viewportHeight, cappedHeight);
  // The rows' room beyond their own height, drawn as empty days (2: borders).
  const fillerHeight =
    scrollerHeight === null ? 0 : Math.max(0, scrollerHeight - naturalHeight - 2);

  return (
    <div className="space-y-m">
      {/* The reservations page's toolbar, for one product: the view switch,
          Semaine / 2 semaines / Mois, ‹ Aujourd'hui › and the month (it opens
          « Aller à une date »); then the statuses, and « Réinitialiser les
          filtres » once they are not the default. A phone keeps the
          navigation and puts the rest behind « Filtres » and the date. */}
      <div className="flex min-w-0 flex-wrap items-center gap-m">
        {toolbarStart ? (
          <div className="flex shrink-0 items-center max-sm:basis-full">{toolbarStart}</div>
        ) : null}

        <TimelineRangeSelect
          disabled={readOnly}
          range={zoom}
          onRangeChange={handleZoomChange}
          className="max-sm:hidden"
        />

        <TimelineNav
          onPrevious={() => scrollByDays(-NAV_DAYS[zoom])}
          onNext={() => scrollByDays(NAV_DAYS[zoom])}
          onToday={goToToday}
          isTodayVisible={
            todayIndex >= leftmostVisibleDayIndex && todayIndex <= rightmostVisibleDayIndex
          }
        />

        <div inert={readOnly} className="max-sm:hidden">
          <TimelineDateJumpDrawer
            variant="popover"
            monthLabel={visibleMonthLabel}
            currentDate={visibleDate}
            onDateChange={goToDate}
          />
        </div>

        {isFetching && hasLoadedOnce && (
          <Spinner className="text-muted-foreground size-3.5 shrink-0" />
        )}

        <div inert={readOnly} className="ms-auto flex shrink-0 items-center gap-xs sm:hidden">
          <TimelineFiltersDrawer
            hiddenStatuses={hiddenStatuses}
            onToggleStatus={toggleStatus}
            onSetVisibleStatuses={setVisibleStatuses}
            range={zoom}
            onRangeChange={handleZoomChange}
            activeCount={hasCustomStatuses ? 1 : 0}
            onReset={resetStatuses}
          />
          <TimelineDateJumpDrawer currentDate={visibleDate} onDateChange={goToDate} />
        </div>

        <div className="ms-auto hidden shrink-0 items-center gap-m sm:flex">
          <TimelineStatusFilterPopover
            readOnly={readOnly}
            hiddenStatuses={hiddenStatuses}
            onToggleStatus={toggleStatus}
            onSetVisibleStatuses={setVisibleStatuses}
          />
          {hasCustomStatuses ? <TimelineResetFiltersButton onReset={resetStatuses} /> : null}
        </div>

        {toolbarEnd ? <div className="flex shrink-0 items-center">{toolbarEnd}</div> : null}
      </div>

      {error && (
        <Alert variant="error">
          <AlertDescription className="flex items-center justify-between gap-l">
            {tErrors(error.startsWith("errors.") ? error.replace("errors.", "") : "generic")}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setError(null);
                setRetryToken((token) => token + 1);
              }}
            >
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Timeline grid */}
      <div
        data-product-timeline-scroll
        ref={scrollerRef}
        onScroll={handleScroll}
        // Scrolls with the arrow keys too: focusable, and named as its tab.
        tabIndex={0}
        role="group"
        aria-label={t("bookings")}
        className="bg-card focus-visible:ring-ring relative overflow-auto overscroll-x-contain corner-m edge-s outline-none select-none focus-visible:ring-2"
        style={
          scrollerHeight === null
            ? { maxHeight: headerHeight + MAX_BODY_HEIGHT }
            : { height: scrollerHeight }
        }
      >
        <div className="relative" style={{ width: unitColumnWidth + timelineWidth }}>
          {/* Sticky header: months, days, availability */}
          <div className="bg-card sticky top-0 z-30 edge-b-s" style={{ height: headerHeight }}>
            <div
              className="absolute top-0 bottom-0"
              style={{ left: unitColumnWidth, width: timelineWidth }}
            >
              {/* Month row — labels stay pinned until pushed by the next
                  month (overflow-clip keeps position:sticky working, unlike
                  overflow-hidden which creates a scroll container) */}
              <div className="relative edge-b-s" style={{ height: MONTH_ROW_HEIGHT }}>
                {monthSegments.map((segment) => (
                  <div
                    key={segment.startIndex}
                    className={cn(
                      "absolute inset-y-0 flex items-center overflow-clip",
                      "edge-r-s",
                      "whitespace-nowrap",
                      "last:edge-r-none",
                    )}
                    style={{
                      left: segment.startIndex * dayWidth,
                      width: segment.days * dayWidth,
                    }}
                  >
                    <span
                      className="text-muted-foreground sticky inline-block px-m text-body-s font-medium"
                      style={{ left: unitColumnWidth }}
                    >
                      {formatMonthLabel(segment.date)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Day row */}
              <div className="flex" style={{ height: DAY_ROW_HEIGHT }}>
                {days.map((date, index) => {
                  const isToday = index === todayIndex;
                  return (
                    <div
                      key={index}
                      className={cn(
                        "flex shrink-0 flex-col items-center justify-center",
                        isWeekend(date) && "bg-muted/40",
                        isToday && "bg-primary/10",
                      )}
                      style={{ width: dayWidth }}
                    >
                      {zoom !== "month" && (
                        <span
                          className={cn(
                            "text-body-xs font-medium uppercase",
                            isToday ? "text-primary" : "text-muted-foreground",
                          )}
                        >
                          {dayNameFormatter.format(date)}
                        </span>
                      )}
                      <span
                        className={cn(
                          "flex h-5 min-w-5 items-center justify-center",
                          "corner-full px-xs",
                          "text-body-s font-heavy tabular-nums",
                          isToday && "text-primary",
                        )}
                      >
                        {date.getDate()}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Availability has no quantity dimension for untracked stock. */}
              {isUntrackedStock ? null : (
                <div
                  data-product-timeline-availability
                  className="bg-muted/30 flex edge-t-s"
                  style={{ height: AVAILABILITY_ROW_HEIGHT }}
                >
                  {availability.map((free, index) => (
                    <div
                      key={index}
                      className={cn(
                        "flex shrink-0 items-center justify-center text-body-xs leading-none tabular-nums",
                        free === 0 ? "text-destructive font-heavy" : "text-muted-foreground",
                      )}
                      style={{ width: dayWidth }}
                      title={t("availableOn", {
                        count: free,
                        // A calendar day of the grid: its own date, on no clock.
                        date: formatWrittenDate(days[index], undefined, "shortDay", locale),
                      })}
                    >
                      {hasLoadedOnce ? free : "·"}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Corner cell */}
            <div
              className={cn(
                "sticky left-0 z-40 flex h-full items-end",
                "edge-r-s px-l pb-s",
                "bg-card",
              )}
              style={{ width: unitColumnWidth }}
            >
              <div className="flex w-full items-center justify-between gap-xs">
                <span className="text-muted-foreground text-body-s font-medium">
                  {isUntrackedStock ? t("bookings") : t("stock")}
                </span>
                {isUntrackedStock ? null : (
                  <span className="bg-muted text-muted-foreground corner-full px-s py-xxs text-body-xs leading-none font-medium tabular-nums">
                    {totalUnits}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Body */}
          <div className="relative" style={{ height: bodyHeight + fillerHeight }}>
            {/* Background: weekends + day grid lines + today */}
            <div
              aria-hidden
              className="absolute inset-y-0"
              style={{
                left: unitColumnWidth,
                width: timelineWidth,
                backgroundImage: [
                  // Weekend shading — windowStart is always Monday aligned
                  `repeating-linear-gradient(to right, transparent 0, transparent ${5 * dayWidth}px, color-mix(in srgb, var(--color-muted) 45%, transparent) ${5 * dayWidth}px, color-mix(in srgb, var(--color-muted) 45%, transparent) ${7 * dayWidth}px)`,
                  // Day grid lines
                  `repeating-linear-gradient(to right, var(--color-border) 0, var(--color-border) 1px, transparent 1px, transparent ${dayWidth}px)`,
                ].join(", "),
              }}
            >
              {/* Today column */}
              {todayIndex >= 0 && todayIndex < daysCount && (
                <div
                  className="bg-primary/5 absolute inset-y-0"
                  style={{ left: todayIndex * dayWidth, width: dayWidth }}
                />
              )}
            </div>

            {/* Unit lanes */}
            {rows.map((row, rowIndex) => (
              <div
                key={row.key}
                className="relative flex edge-b-s last:edge-b-none"
                style={{ height: ROW_HEIGHT }}
              >
                <div
                  className={cn(
                    "sticky left-0 z-20 flex shrink-0 items-center",
                    "edge-r-s px-l",
                    "bg-card",
                  )}
                  style={{ width: unitColumnWidth }}
                >
                  {row.label !== null && (
                    <span
                      className={cn(
                        "truncate text-body-s",
                        trackUnits ? "text-foreground font-medium" : "text-muted-foreground",
                      )}
                      title={row.label}
                    >
                      {row.label}
                    </span>
                  )}
                </div>

                <div
                  className={cn("relative", isCreateEnabled && "cursor-crosshair")}
                  style={{ width: timelineWidth }}
                  onPointerDown={
                    isCreateEnabled ? (event) => handleLanePointerDown(rowIndex, event) : undefined
                  }
                  onPointerMove={handleLanePointerMove}
                  onPointerUp={handleLanePointerUp}
                  onPointerCancel={handleLanePointerCancel}
                >
                  {/* Drag-to-create selection */}
                  {dragSelection?.rowIndex === rowIndex && (
                    <div
                      className={cn(
                        "absolute inset-y-1 z-6",
                        "corner-s edge-m border-dashed",
                        "border-primary/60 bg-primary/10 pointer-events-none",
                      )}
                      style={{
                        left: dragSelection.startIndex * dayWidth + 1,
                        width:
                          (dragSelection.endIndex - dragSelection.startIndex + 1) * dayWidth - 2,
                      }}
                    />
                  )}

                  {/* Downtimes */}
                  {placedDowntimes
                    .filter((placed) => placed.laneIndex === rowIndex)
                    .map((placed) => {
                      const from = Math.max(0, placed.startIndex);
                      const to = Math.min(daysCount - 1, placed.endIndex);
                      if (to < from) return null;

                      return (
                        <div
                          key={placed.downtime.id}
                          className={cn(
                            "absolute z-4 flex items-center gap-xs overflow-hidden",
                            "corner-s edge-s border-dashed px-m",
                            "text-body-s",
                            "text-muted-foreground",
                          )}
                          style={{
                            left: from * dayWidth + 2,
                            width: (to - from + 1) * dayWidth - 4,
                            top: (ROW_HEIGHT - BAR_HEIGHT) / 2,
                            height: BAR_HEIGHT,
                            backgroundImage:
                              "repeating-linear-gradient(45deg, transparent 0, transparent 5px, color-mix(in srgb, var(--color-muted-foreground) 14%, transparent) 5px, color-mix(in srgb, var(--color-muted-foreground) 14%, transparent) 7px)",
                          }}
                          title={`${tDowntime(placed.downtime.reason)} · ${formatWrittenDate(placed.downtime.startsAt, timezone, "shortDay", locale)}${
                            placed.downtime.endsAt
                              ? ` – ${formatWrittenDate(placed.downtime.endsAt, timezone, "shortDay", locale)}`
                              : ""
                          }`}
                        >
                          <Wrench className="h-3 w-3 shrink-0" />
                          <span className="truncate">{tDowntime(placed.downtime.reason)}</span>
                        </div>
                      );
                    })}

                  {/* First load: a bar where the bookings will stand */}
                  {!hasLoadedOnce && !error && (
                    <Skeleton
                      aria-hidden
                      className="absolute corner-s"
                      style={{
                        left:
                          (leftmostVisibleDayIndex + skeletonBarAt(rowIndex).from) * dayWidth + 2,
                        width: skeletonBarAt(rowIndex).length * dayWidth - 4,
                        top: (ROW_HEIGHT - BAR_HEIGHT) / 2,
                        height: BAR_HEIGHT,
                      }}
                    />
                  )}

                  {/* Reservations */}
                  {placedReservations
                    .filter((placed) => placed.laneIndex === rowIndex)
                    .map((placed) => {
                      const from = Math.max(0, placed.startIndex);
                      const to = Math.min(daysCount - 1, placed.endIndex);
                      if (to < from) return null;

                      return (
                        <TimelineReservationBar
                          key={`${placed.reservation.id}-${rowIndex}`}
                          reservation={placed.reservation}
                          currency={currency}
                          onOpen={
                            onOpenReservation
                              ? () => onOpenReservation(placed.reservation.id)
                              : undefined
                          }
                          href={getReservationHref?.(placed.reservation.id)}
                          isConflict={placed.isConflict}
                          isLabelSticky
                          stickyLabelOffset={unitColumnWidth}
                          continuesBeforeViewport={placed.startIndex < leftmostVisibleDayIndex}
                          style={{
                            left: from * dayWidth + 2,
                            width: (to - from + 1) * dayWidth - 4,
                            top: (ROW_HEIGHT - BAR_HEIGHT) / 2,
                            height: BAR_HEIGHT,
                          }}
                        />
                      );
                    })}
                </div>
              </div>
            ))}
            {/* The room left under the last unit: empty days, the unit column
                carried on so the planning reads as one grid to the bottom. */}
            {fillerHeight > 0 ? (
              <div aria-hidden className="relative flex" style={{ height: fillerHeight }}>
                <div
                  className="bg-card sticky left-0 z-20 shrink-0 edge-r-s"
                  style={{ width: unitColumnWidth }}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Drag-to-create is mouse-only, so the hint has no audience on a phone */}
      {isCreateEnabled && (
        <p className="text-muted-foreground text-body-s max-sm:hidden">{t("dragHint")}</p>
      )}
    </div>
  );
}

/**
 * The height from the top of `ref` to the bottom of the visible screen, in its
 * scrolling container (the dashboard's, or the window), the page scrolled to
 * the top; less the drag hint under the planning, the page's bottom padding
 * and a phone's tab bar. `null` until measured, or when not asked.
 */
function useViewportFill(ref: React.RefObject<HTMLElement | null>, enabled: boolean) {
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element) {
      setHeight(null);
      return;
    }

    let parent: HTMLElement | null = element.parentElement;
    while (parent && parent !== document.body) {
      const { overflowY } = getComputedStyle(parent);
      if (overflowY === "auto" || overflowY === "scroll") break;
      parent = parent.parentElement;
    }
    const scroller = parent && parent !== document.body ? parent : null;

    const measure = () => {
      // In a hidden tab the planning has no box: measured once it shows
      // (the observer on the element fires then), not from where it is not.
      if (element.getClientRects().length === 0) return;
      const top = element.getBoundingClientRect().top;
      const offset = scroller
        ? top - scroller.getBoundingClientRect().top + scroller.scrollTop
        : top + window.scrollY;
      const visible = scroller ? scroller.clientHeight : window.innerHeight;
      // The tab bar's height is a `calc()`: resolved by a probe that uses it.
      const probe = document.createElement("div");
      probe.style.cssText =
        "position:absolute;visibility:hidden;height:var(--dashboard-tabbar-h,0px)";
      document.body.appendChild(probe);
      const tabBar = probe.offsetHeight;
      probe.remove();
      // The drag hint (≈ 28 px) and the page's bottom padding (≈ 24 px).
      setHeight(Math.max(0, Math.floor(visible - offset - tabBar - 52)));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (scroller) observer.observe(scroller);
    observer.observe(document.documentElement);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref, enabled]);

  return height;
}

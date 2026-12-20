"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

import { CalendarClock, Check, ChevronsUpDown, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { parseAsArrayOf, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { z } from "zod";

import {
  Badge,
  Button,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";

import {
  CALENDAR_RANGES,
  type CalendarRange,
  DEFAULT_VISIBLE_STATUSES,
  RESERVATION_STATUSES,
  TODAY_OPERATIONS,
  type TodayOperation,
} from "./calendar-query";
import {
  hasCustomStatusSelection,
  TIMELINE_ACTIVE_CONTROL,
  TIMELINE_CONTROL_HEIGHT,
  TimelineFiltersDrawer,
  TimelineNav,
  TimelineRangeSelect,
  TimelineResetFiltersButton,
  TimelineStatusFilterPopover,
} from "./timeline-controls";
import { TimelineDateJumpDrawer } from "./timeline-date-jump-drawer";
import type { Product } from "./types";

// =============================================================================
// Shared filter state — planning and calendar read/write the same URL params
// =============================================================================

const timelineFiltersStorageSchema = z.object({
  range: z.enum(CALENDAR_RANGES),
  productIds: z.array(z.string().min(1)),
  statuses: z.array(z.enum(RESERVATION_STATUSES)),
  operation: z.enum(TODAY_OPERATIONS).nullable(),
});

const TIMELINE_FILTERS_STORAGE_PREFIX = "reservations-timeline-filters:v1";

export interface TimelineFilters {
  range: CalendarRange;
  hasActiveFilters: boolean;
  /** Number of filter groups narrowed away from their default (0-3) */
  activeFilterCount: number;
  /** Empty means "all products" */
  selectedProductIds: Set<string>;
  selectedProducts: Product[];
  hiddenStatuses: Set<string>;
  todayOperation: TodayOperation | null;
  setRange: (range: CalendarRange) => void;
  setSelectedProductIds: (productIds: string[]) => void;
  toggleStatus: (status: string) => void;
  setVisibleStatuses: (visible: Set<string>) => void;
  setTodayOperation: (operation: TodayOperation | null) => void;
  resetFilters: () => void;
}

/**
 * `lockedProductId`: one product's timeline (the product page). The product
 * filter is that product and the operation of the day does not apply; span
 * and statuses share the product page's own URL keys (`resaZoom`,
 * `resaStatus`), so its Calendrier and Planning show the same thing, and
 * nothing is stored for the store's reservations page.
 */
export function useTimelineFilters(
  products: Product[],
  storeId: string,
  persistFilters = true,
  lockedProductId?: string,
): TimelineFilters {
  const persist = persistFilters && !lockedProductId;
  const [state, setState] = useQueryStates(
    {
      range: parseAsStringLiteral(CALENDAR_RANGES).withDefault("week"),
      productIds: parseAsArrayOf(parseAsString).withDefault([]),
      // Legacy single-product links (old calendar page, month-view drill-downs)
      productId: parseAsString,
      operation: parseAsStringLiteral(TODAY_OPERATIONS),
      period: parseAsString,
      statuses: parseAsArrayOf(parseAsStringLiteral(RESERVATION_STATUSES)).withDefault(
        DEFAULT_VISIBLE_STATUSES,
      ),
    },
    {
      history: "replace",
      urlKeys: lockedProductId ? { range: "resaZoom", statuses: "resaStatus" } : undefined,
    },
  );
  const didAttemptRestoreRef = useRef(false);
  const [hasRestoredFilters, setHasRestoredFilters] = useState(false);
  const storageKey = `${TIMELINE_FILTERS_STORAGE_PREFIX}:${storeId}`;

  const selectedProducts = useMemo(() => {
    if (lockedProductId) return products.filter((product) => product.id === lockedProductId);
    const ids =
      state.productIds.length > 0
        ? state.productIds
        : state.productId && state.productId !== "all"
          ? [state.productId]
          : [];
    const idSet = new Set(ids);

    return products.filter((product) => idSet.has(product.id));
  }, [lockedProductId, products, state.productId, state.productIds]);

  const selectedProductIds = useMemo(
    () => new Set(selectedProducts.map((product) => product.id)),
    [selectedProducts],
  );

  const hiddenStatuses = useMemo(
    () =>
      new Set<string>(RESERVATION_STATUSES.filter((status) => !state.statuses.includes(status))),
    [state.statuses],
  );

  const hasCustomStatuses = hasCustomStatusSelection(state.statuses);
  // A locked product is not a filter the user set, and has no operation.
  const hasProductFilter = !lockedProductId && selectedProductIds.size > 0;
  // The list's own filters share the URL (`period=overdue&operation=departure` from
  // the home's late links): an operation paired with a list-only period is the
  // list's, never the timeline's « départs du jour ».
  const listOnlyPeriod = state.period !== null && state.period !== "today";
  const todayOperation = lockedProductId || listOnlyPeriod ? null : state.operation;
  const hasActiveFilters = hasProductFilter || todayOperation !== null || hasCustomStatuses;
  const activeFilterCount =
    (hasProductFilter ? 1 : 0) + (todayOperation !== null ? 1 : 0) + (hasCustomStatuses ? 1 : 0);

  // URL values win so shared links stay deterministic. Missing filters are
  // restored from storage after hydration, scoped to the active store.
  useEffect(() => {
    if (!persist || didAttemptRestoreRef.current) return;
    didAttemptRestoreRef.current = true;

    const restoreFilters = async () => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (!raw) return;

        const parsedJson: unknown = JSON.parse(raw);
        const parsed = timelineFiltersStorageSchema.safeParse(parsedJson);
        if (!parsed.success) return;

        const searchParams = new URLSearchParams(window.location.search);
        const hasProductFilter = searchParams.has("productIds") || searchParams.has("productId");
        const hasOperationFilter = searchParams.has("operation") || searchParams.has("period");
        const availableProductIds = new Set(products.map((product) => product.id));
        const restoredProductIds = parsed.data.productIds.filter((productId) =>
          availableProductIds.has(productId),
        );

        await setState({
          range: searchParams.has("range") ? state.range : parsed.data.range,
          productIds: hasProductFilter ? state.productIds : restoredProductIds,
          productId: hasProductFilter ? state.productId : null,
          statuses: searchParams.has("statuses") ? state.statuses : parsed.data.statuses,
          operation: hasOperationFilter ? state.operation : parsed.data.operation,
          period: hasOperationFilter ? state.period : parsed.data.operation ? "today" : null,
        });
      } catch {
        // Invalid or unavailable storage falls back to the URL/default state.
      } finally {
        setHasRestoredFilters(true);
      }
    };

    void restoreFilters();
  }, [
    persist,
    products,
    setState,
    state.operation,
    state.period,
    state.productId,
    state.productIds,
    state.range,
    state.statuses,
    storageKey,
  ]);

  useEffect(() => {
    if (!persist || !hasRestoredFilters) return;

    const storedFilters = {
      range: state.range,
      productIds: Array.from(selectedProductIds),
      statuses: state.statuses,
      operation: todayOperation,
    } satisfies z.infer<typeof timelineFiltersStorageSchema>;

    try {
      window.localStorage.setItem(storageKey, JSON.stringify(storedFilters));
    } catch {
      // Persistence is best-effort when storage is disabled or full.
    }
  }, [
    persist,
    hasRestoredFilters,
    selectedProductIds,
    todayOperation,
    state.range,
    state.statuses,
    storageKey,
  ]);

  // Keep canonical status order so nuqs' clearOnDefault recognizes the
  // default set and drops the param from the URL.
  const setVisibleStatuses = (visible: Set<string>) => {
    void setState({
      statuses: RESERVATION_STATUSES.filter((status) => visible.has(status)),
    });
  };

  return {
    range: state.range,
    hasActiveFilters,
    activeFilterCount,
    selectedProductIds,
    selectedProducts,
    hiddenStatuses,
    todayOperation,
    setRange: (range) => void setState({ range }),
    setSelectedProductIds: (productIds) => void setState({ productIds, productId: null }),
    toggleStatus: (status) => {
      const visible = new Set<string>(state.statuses);
      if (visible.has(status)) {
        visible.delete(status);
      } else {
        visible.add(status);
      }
      setVisibleStatuses(visible);
    },
    setVisibleStatuses,
    setTodayOperation: (operation) =>
      void setState({
        operation,
        period: operation ? "today" : null,
      }),
    resetFilters: () =>
      void setState(
        lockedProductId
          ? { statuses: DEFAULT_VISIBLE_STATUSES }
          : {
              productIds: [],
              productId: null,
              statuses: DEFAULT_VISIBLE_STATUSES,
              operation: null,
              period: null,
            },
      ),
  };
}

// =============================================================================
// Product filter — same shape as the "Add item" picker on the edit page
// =============================================================================

function ProductFilterCombobox({
  products,
  selectedProductIds,
  onChange,
  triggerClassName,
}: {
  products: Product[];
  selectedProductIds: Set<string>;
  onChange: (productIds: string[]) => void;
  triggerClassName?: string;
}) {
  const t = useTranslations("dashboard.calendar");
  const tTimeline = useTranslations("dashboard.calendar.timeline");
  const tProducts = useTranslations("dashboard.products.form");
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const filteredProducts = products.filter((product) =>
    product.name.toLowerCase().includes(searchQuery.trim().toLowerCase()),
  );

  const toggleProduct = (productId: string) => {
    const next = new Set(selectedProductIds);
    if (next.has(productId)) {
      next.delete(productId);
    } else {
      next.add(productId);
    }
    // Preserve the product order so the URL stays stable across toggles
    onChange(products.filter((product) => next.has(product.id)).map((product) => product.id));
  };

  const triggerLabel =
    selectedProductIds.size === 0
      ? t("allProducts")
      : selectedProductIds.size === 1
        ? (products.find((product) => selectedProductIds.has(product.id))?.name ?? t("allProducts"))
        : tTimeline("productsSelected", { count: selectedProductIds.size });

  const isActive = selectedProductIds.size > 0;

  return (
    <div className={cn("relative", triggerClassName ? "w-full" : "w-44")}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              variant="outline"
              role="combobox"
              aria-expanded={open}
              aria-label={`${t("filterByProduct")} : ${triggerLabel}`}
              className={cn(
                "group w-full justify-between [&>span]:min-w-0 [&>span]:first:w-full",
                TIMELINE_CONTROL_HEIGHT,
                isActive && cn(TIMELINE_ACTIVE_CONTROL, "pe-[calc(var(--space-xxl)*1.5)]"),
                triggerClassName,
              )}
            />
          }
        >
          <span className=" flex-1 truncate text-start">{triggerLabel}</span>
          {isActive ? null : (
            <ChevronsUpDown
              data-slot="icon"
              className="size-4 shrink-0 opacity-70 transition-opacity group-hover:opacity-100"
            />
          )}
        </PopoverTrigger>
        {/* Wide enough that most product names read in full; the positioner
          caps it to the viewport on a phone. */}
        <PopoverContent
          align="end"
          className="w-100 max-w-(--available-width) p-zero pt-xs *:p-zero"
        >
          <Command open items={filteredProducts} filter={null}>
            <CommandInput
              placeholder={tTimeline("searchProductsPlaceholder", { count: products.length })}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            <CommandEmpty>{tTimeline("noProductsFound")}</CommandEmpty>
            <CommandList className="max-h-[320px] not-empty:pt-zero">
              <CommandGroup>
                {filteredProducts.map((product) => {
                  const isSelected = selectedProductIds.has(product.id);

                  return (
                    <CommandItem
                      key={product.id}
                      value={product.id}
                      onClick={() => toggleProduct(product.id)}
                      // The thumbnail sits as far from the edge as from the top,
                      // its corner concentric with the row's.
                      className="flex items-center gap-m ps-s"
                    >
                      <ProductImage
                        src={product.images?.[0]}
                        alt=""
                        sizes="48px"
                        containerClassName="w-12 shrink-0 corner-s"
                      />
                      <span className="min-w-0 flex-1 truncate">{product.name}</span>
                      <Badge variant="secondary" className="tabular-nums">
                        {product.stockKind === "untracked"
                          ? tProducts("stockKindUntracked")
                          : t("productsView.units", { count: product.quantity })}
                      </Badge>
                      <Check className={cn("size-4 shrink-0", !isSelected && "opacity-0")} />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
          {selectedProductIds.size > 0 && (
            <div className="edge-t-s p-xs">
              <Button variant="ghost" size="sm" className="w-full" onClick={() => onChange([])}>
                {t("allProducts")}
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>
      {/* Chosen products: a cross empties the choice without reopening the
          list (it sits over the trigger, a sibling — not a button in a button). */}
      {isActive ? (
        <button
          type="button"
          aria-label={t("allProducts")}
          onClick={() => onChange([])}
          className="bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-ring absolute end-2 top-1/2 inline-flex size-5 -translate-y-1/2 items-center justify-center corner-full outline-none focus-visible:ring-2 pointer-coarse:after:absolute pointer-coarse:after:size-11"
        >
          <X className="size-3" />
        </button>
      ) : null}
    </div>
  );
}

// =============================================================================
// Individual filter controls — shared between the desktop toolbar row and the
// mobile filter drawer, so both always offer exactly the same choices.
// =============================================================================

function OperationSelect({
  filters,
  onToday,
  className,
}: {
  filters: TimelineFilters;
  onToday: () => void;
  className?: string;
}) {
  const tTimeline = useTranslations("dashboard.calendar.timeline");

  return (
    <Select
      value={filters.todayOperation ?? "all"}
      onValueChange={(value: string | null) => {
        if (value === null) return;
        filters.setTodayOperation(value === "all" ? null : (value as TodayOperation));
        if (value !== "all") onToday();
      }}
    >
      <SelectTrigger
        className={cn(
          "w-auto sm:min-h-9",
          filters.todayOperation && TIMELINE_ACTIVE_CONTROL,
          className,
        )}
        aria-label={tTimeline("operationFilter")}
      >
        <CalendarClock data-slot="icon" className="size-4 shrink-0" />
        <SelectValue>
          {filters.todayOperation
            ? tTimeline(
                filters.todayOperation === "departure" ? "todaysDepartures" : "todaysReturns",
              )
            : tTimeline("allOperations")}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all" label={tTimeline("allOperations")}>
          {tTimeline("allOperations")}
        </SelectItem>
        <SelectItem value="departure" label={tTimeline("todaysDepartures")}>
          {tTimeline("todaysDepartures")}
        </SelectItem>
        <SelectItem value="return" label={tTimeline("todaysReturns")}>
          {tTimeline("todaysReturns")}
        </SelectItem>
      </SelectContent>
    </Select>
  );
}

// =============================================================================
// Toolbar
// =============================================================================

interface TimelineToolbarProps {
  products: Product[];
  filters: TimelineFilters;
  /** Date currently centered in the timeline viewport */
  currentDate: Date;
  /** Month currently centered in the scroller */
  monthLabel: string;
  isFetching: boolean;
  /** Today is in the viewport: « Aujourd'hui » is greyed out. */
  isTodayVisible: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
  onDateChange: (date: Date) => void;
  /** Views snapshot their scroll anchor before switching zoom */
  onRangeChange: (range: CalendarRange) => void;
  /**
   * One product's timeline (the product page): no product filter and no
   * operation of the day — those are about the whole store.
   */
  lockedToProduct?: boolean;
  /** Before everything: the product page's view switcher. */
  start?: ReactNode;
}

/**
 * Two groups. Left, how the view is set: its span (Semaine, 2 semaines,
 * Mois), ‹ Aujourd'hui › and the month shown, which opens « Aller à une
 * date ». Right, what it shows: the filters, then « Réinitialiser les
 * filtres » as soon as one is not the default. A phone keeps the navigation
 * and puts the rest behind « Filtres » and the date.
 */
export function TimelineToolbar({
  products,
  filters,
  currentDate,
  monthLabel,
  isFetching,
  isTodayVisible,
  onPrevious,
  onNext,
  onToday,
  onDateChange,
  onRangeChange,
  lockedToProduct = false,
  start,
}: TimelineToolbarProps) {
  const tTimeline = useTranslations("dashboard.calendar.timeline");

  const statusProps = {
    hiddenStatuses: filters.hiddenStatuses,
    onToggleStatus: filters.toggleStatus,
    onSetVisibleStatuses: filters.setVisibleStatuses,
  };

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-m">
      {start ? <div className="flex shrink-0 items-center max-sm:basis-full">{start}</div> : null}

      <TimelineRangeSelect
        range={filters.range}
        onRangeChange={onRangeChange}
        className="max-sm:hidden"
      />

      <TimelineNav
        onPrevious={onPrevious}
        onNext={onNext}
        onToday={onToday}
        isTodayVisible={isTodayVisible}
      />

      <div className="max-sm:hidden">
        <TimelineDateJumpDrawer
          variant="popover"
          monthLabel={monthLabel}
          currentDate={currentDate}
          onDateChange={onDateChange}
        />
      </div>

      {isFetching && <Spinner className="text-muted-foreground size-3.5 shrink-0" />}

      {/* Phone: what the view shows, behind one trigger, and the date */}
      <div className="ms-auto flex shrink-0 items-center gap-xs sm:hidden">
        <TimelineFiltersDrawer
          {...statusProps}
          range={filters.range}
          onRangeChange={onRangeChange}
          activeCount={filters.activeFilterCount}
          onReset={filters.resetFilters}
          extraSections={
            lockedToProduct ? null : (
              <>
                <section className="space-y-m">
                  <p className="text-muted-foreground text-body-s font-medium uppercase">
                    {tTimeline("sectionOperation")}
                  </p>
                  <OperationSelect filters={filters} onToday={onToday} className="w-full" />
                </section>
                <section className="space-y-m">
                  <p className="text-muted-foreground text-body-s font-medium uppercase">
                    {tTimeline("sectionProducts")}
                  </p>
                  <ProductFilterCombobox
                    products={products}
                    selectedProductIds={filters.selectedProductIds}
                    onChange={filters.setSelectedProductIds}
                    triggerClassName="w-full"
                  />
                </section>
              </>
            )
          }
        />
        <TimelineDateJumpDrawer currentDate={currentDate} onDateChange={onDateChange} />
      </div>

      {/* Computer: the filters inline, the reset at the end */}
      <div
        className={cn(
          "hidden min-w-0 flex-wrap items-center justify-end gap-m",
          "ms-auto",
          "sm:flex",
        )}
      >
        {lockedToProduct ? null : <OperationSelect filters={filters} onToday={onToday} />}
        <TimelineStatusFilterPopover {...statusProps} />
        {lockedToProduct ? null : (
          <ProductFilterCombobox
            products={products}
            selectedProductIds={filters.selectedProductIds}
            onChange={filters.setSelectedProductIds}
          />
        )}
        {filters.hasActiveFilters ? (
          <TimelineResetFiltersButton onReset={filters.resetFilters} />
        ) : null}
      </div>
    </div>
  );
}

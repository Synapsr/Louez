"use client";

import type { ReactNode } from "react";
import { useState } from "react";

import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, ListFilter, LocateFixed } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Checkbox,
  Drawer,
  DrawerClose,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { ACTIVE_FILTER_CONTROL } from "@/components/dashboard/shared/filter-states";
import { TimelineFilterBadge } from "@/components/dashboard/reservations-timeline/timeline-filter-badge";
import { getStatusDotClass } from "@/components/dashboard/reservations-timeline/timeline-reservation-bar";

import {
  CALENDAR_RANGES,
  type CalendarRange,
  DEFAULT_VISIBLE_STATUSES,
  RESERVATION_STATUSES,
} from "./calendar-query";

// =============================================================================
// The controls every reservations timeline shares — the page's Calendrier and
// Planning, the product page's Calendrier and Planning. One height for all of
// them (36 px with a mouse, 44 px on a touch screen), one order, one look for a
// filter that no longer shows everything.
// =============================================================================

/**
 * A toolbar control's height: 36 px, a 44 px target on a touch screen (as a
 * Button's `touch`), for the controls that are not a Button of their own.
 */
export const TIMELINE_CONTROL_HEIGHT = "h-9 pointer-coarse:h-11";

/** A filter narrowed away from its default: tinted, so it shows even closed. */
export const TIMELINE_ACTIVE_CONTROL = ACTIVE_FILTER_CONTROL;

/** True once the visible statuses differ from the noise-reducing default set. */
export function hasCustomStatusSelection(visibleStatuses: readonly string[]) {
  return (
    visibleStatuses.length !== DEFAULT_VISIBLE_STATUSES.length ||
    DEFAULT_VISIBLE_STATUSES.some((status) => !visibleStatuses.includes(status))
  );
}

/**
 * Statuses shown, but only once the selection is non-default — the default set
 * already hides the terminal statuses, and badging that made the toolbar read
 * as "5 filters active" on a page nobody had touched.
 */
export function visibleStatusBadgeCount(hiddenStatuses: Set<string>): number | null {
  const visible = RESERVATION_STATUSES.filter((status) => !hiddenStatuses.has(status));
  return hasCustomStatusSelection(visible) ? visible.length : null;
}

// -----------------------------------------------------------------------------
// Navigation: ‹ Aujourd'hui › as one block, each arrow on the side it moves to
// -----------------------------------------------------------------------------

interface TimelineNavProps {
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
  /** Today is on screen: « Aujourd'hui » has nothing to do, it says so. */
  isTodayVisible: boolean;
}

export function TimelineNav({ onPrevious, onNext, onToday, isTodayVisible }: TimelineNavProps) {
  const t = useTranslations("dashboard.calendar");
  const tTimeline = useTranslations("dashboard.calendar.timeline");
  const segment = cn(
    "corner-zero edge-none shadow-none before:hidden",
    TIMELINE_CONTROL_HEIGHT,
  );

  return (
    <div
      role="group"
      className={cn(
        "bg-card shadow-hairline flex shrink-0 items-stretch overflow-hidden corner-full",
        TIMELINE_CONTROL_HEIGHT,
      )}
    >
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn(segment, "w-9 pointer-coarse:w-11")}
        aria-label={tTimeline("previous")}
        onClick={onPrevious}
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className={cn(segment, "edge-x-s px-l max-sm:w-11 max-sm:px-zero")}
        disabled={isTodayVisible}
        aria-label={t("today")}
        onClick={onToday}
      >
        {/* The crosshair says "recenter" where the word does not fit */}
        <LocateFixed className="sm:hidden" />
        <span className="max-sm:hidden">{t("today")}</span>
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn(segment, "w-9 pointer-coarse:w-11")}
        aria-label={tTimeline("next")}
        data-timeline-nav="next"
        onClick={onNext}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Semaine / 2 semaines / Mois: how wide the view is — a setting, not a filter
// -----------------------------------------------------------------------------

export function TimelineRangeSelect({
  range,
  onRangeChange,
  className,
  disabled = false,
}: {
  range: CalendarRange;
  onRangeChange: (range: CalendarRange) => void;
  className?: string;
  disabled?: boolean;
}) {
  const t = useTranslations("dashboard.calendar");
  const tTimeline = useTranslations("dashboard.calendar.timeline");

  return (
    <Select
      disabled={disabled}
      value={range}
      onValueChange={(value: string | null) => {
        if (value !== null) onRangeChange(value as CalendarRange);
      }}
    >
      <SelectTrigger
        className={cn("w-36 sm:min-h-9", className)}
        aria-label={tTimeline("rangeLabel")}
      >
        <CalendarIcon data-slot="icon" className="size-4 shrink-0" />
        <SelectValue>{t(`periods.${range}`)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {CALENDAR_RANGES.map((period) => (
          <SelectItem key={period} value={period} label={t(`periods.${period}`)}>
            {t(`periods.${period}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// -----------------------------------------------------------------------------
// Statuses
// -----------------------------------------------------------------------------

interface StatusFilterProps {
  hiddenStatuses: Set<string>;
  onToggleStatus: (status: string) => void;
  onSetVisibleStatuses: (visible: Set<string>) => void;
}

export function TimelineStatusFilterList({
  hiddenStatuses,
  onToggleStatus,
  onSetVisibleStatuses,
}: StatusFilterProps) {
  const t = useTranslations("dashboard.calendar");
  const tTimeline = useTranslations("dashboard.calendar.timeline");

  return (
    <div className="space-y-xxs">
      {RESERVATION_STATUSES.map((status) => (
        <Label
          key={status}
          className={cn(
            "flex items-center gap-m",
            "corner-s px-m py-s",
            "text-body-m font-regular",
            "cursor-pointer",
            "hover:bg-muted/60",
          )}
        >
          <Checkbox
            data-product-timeline-status={status}
            checked={!hiddenStatuses.has(status)}
            onCheckedChange={() => onToggleStatus(status)}
          />
          <span className={cn("h-2 w-2 shrink-0 corner-full", getStatusDotClass(status))} />
          <span className="flex-1">{t(`status.${status}`)}</span>
        </Label>
      ))}
      {hiddenStatuses.size > 0 && (
        <Button
          variant="tertiary"
          className="mt-xs w-full"
          onClick={() => onSetVisibleStatuses(new Set(RESERVATION_STATUSES))}
        >
          {tTimeline("showAll")}
        </Button>
      )}
    </div>
  );
}

export function TimelineStatusFilterPopover({
  readOnly = false,
  ...props
}: StatusFilterProps & { readOnly?: boolean }) {
  const tTimeline = useTranslations("dashboard.calendar.timeline");
  const badgeCount = visibleStatusBadgeCount(props.hiddenStatuses);

  return (
    <Popover modal={readOnly ? false : undefined}>
      <PopoverTrigger
        data-demo-target="product-timeline-status-filter"
        render={
          <Button
            variant="outline"
            size="icon"
            touch
            className={cn(badgeCount !== null && TIMELINE_ACTIVE_CONTROL)}
            aria-label={tTimeline("statusFilter")}
          />
        }
      >
        <ListFilter />
        <TimelineFilterBadge count={badgeCount} />
      </PopoverTrigger>
      <PopoverContent
        initialFocus={readOnly ? false : undefined}
        finalFocus={readOnly ? false : undefined}
        align="end"
        className="w-52"
      >
        <TimelineStatusFilterList {...props} />
      </PopoverContent>
    </Popover>
  );
}

// -----------------------------------------------------------------------------
// « Réinitialiser les filtres », as soon as a filter is not the default one
// -----------------------------------------------------------------------------

export function TimelineResetFiltersButton({ onReset }: { onReset: () => void }) {
  const tTimeline = useTranslations("dashboard.calendar.timeline");

  return (
    <Button variant="ghost" size="sm" className="text-primary h-9 shrink-0" onClick={onReset}>
      {tTimeline("resetFilters")}
    </Button>
  );
}

// -----------------------------------------------------------------------------
// Phone: the controls behind one trigger, always in the same order — how the
// view is set (Mode d'affichage) first, then what it shows.
// -----------------------------------------------------------------------------

export function TimelineFiltersDrawer({
  range,
  onRangeChange,
  extraSections,
  activeCount,
  onReset,
  ...statusProps
}: StatusFilterProps & {
  range: CalendarRange;
  onRangeChange: (range: CalendarRange) => void;
  /** The page's own sections (Opération du jour, Produits), between the two. */
  extraSections?: ReactNode;
  /** Filter groups narrowed away from their default (the trigger's badge). */
  activeCount: number;
  onReset: () => void;
}) {
  const t = useTranslations("dashboard.calendar");
  const tTimeline = useTranslations("dashboard.calendar.timeline");
  const [open, setOpen] = useState(false);

  return (
    <Drawer position="bottom" open={open} onOpenChange={setOpen}>
      <DrawerTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            touch
            className={cn(activeCount > 0 && TIMELINE_ACTIVE_CONTROL)}
            aria-label={tTimeline("filters")}
          />
        }
      >
        <ListFilter />
        <TimelineFilterBadge count={activeCount || null} />
      </DrawerTrigger>
      <DrawerPopup>
        <DrawerHeader>
          <DrawerTitle>{tTimeline("filters")}</DrawerTitle>
          <DrawerDescription>{tTimeline("filtersDescription")}</DrawerDescription>
        </DrawerHeader>
        <DrawerPanel className="space-y-xxl">
          <section className="space-y-m">
            <p className="text-muted-foreground text-body-s font-medium uppercase">
              {t("viewMode.label")}
            </p>
            <TimelineRangeSelect range={range} onRangeChange={onRangeChange} className="w-full" />
          </section>

          {extraSections}

          <section className="space-y-m">
            <p className="text-muted-foreground text-body-s font-medium uppercase">
              {tTimeline("sectionStatus")}
            </p>
            <TimelineStatusFilterList {...statusProps} />
          </section>
        </DrawerPanel>
        <DrawerFooter>
          {/* Like the list filters' Reset: it leaves too, so it takes the start. */}
          <Button
            data-dismiss
            variant="outline"
            disabled={activeCount === 0}
            onClick={() => {
              onReset();
              setOpen(false);
            }}
          >
            {tTimeline("resetFilters")}
          </Button>
          <DrawerClose render={<Button />}>{tTimeline("applyFilters")}</DrawerClose>
        </DrawerFooter>
      </DrawerPopup>
    </Drawer>
  );
}

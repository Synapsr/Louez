import type { ReactNode } from "react";

import { Skeleton } from "@louez/ui";
import { cn } from "@louez/utils";

import { LIST_CONTROL } from "@/components/dashboard/shared/list-toolbar";

// The grid's measures (calendar-view.tsx, planning-timeline.tsx).
const HEADER_HEIGHT = 26 + 42;
// As many days as the grid class below draws (`repeat(11, …)`).
const DAY_COUNT = 11;

/**
 * Reservations spread over the lanes, as a week of bookings looks: start day,
 * length in days, within the first 11 days on screen.
 */
const SKELETON_BARS: readonly (readonly [number, number])[] = [
  [0, 2],
  [3, 3],
  [6, 4],
  [1, 3],
  [5, 2],
  [8, 3],
  [0, 4],
  [6, 2],
];

/** The placeholder bar of a lane: its first day among those on screen, and its length in days. */
export const skeletonBarAt = (lane: number) => {
  const [from, length] = SKELETON_BARS[lane % SKELETON_BARS.length];
  return { from, length };
};

/**
 * The reservations' calendar or planning while it loads: the bar (range,
 * previous / today / next, the month, the filters), then the grid's frame and
 * its header of days, with bars where bookings will sit. `planning` adds the
 * column of products (or units) on the left, one per row. `start` is what
 * leads the bar, the view switch when there is one.
 */
export const TimelineSkeleton = ({
  variant,
  start,
  filters = 3,
  rows = 8,
  className,
}: {
  variant: "calendar" | "planning";
  start?: ReactNode;
  /** How many filter controls end the bar from `sm`. */
  filters?: number;
  rows?: number;
  className?: string;
}) => {
  const isPlanning = variant === "planning";
  // Planning rows are 44 px, the calendar's lanes 34 px.
  const rowHeight = isPlanning ? 44 : 34;

  return (
    <div aria-busy="true" className={cn("flex min-h-0 flex-1 flex-col gap-m", className)}>
      <div className="flex min-w-0 flex-wrap items-center gap-m">
        {start ? <div className="flex shrink-0 items-center max-sm:basis-full">{start}</div> : null}
        <Skeleton className={cn(LIST_CONTROL, "w-36 max-sm:hidden")} />
        <Skeleton className={cn(LIST_CONTROL, "w-30 sm:w-36")} />
        <Skeleton className="h-5 w-28 max-sm:hidden" />
        <div className="ms-auto flex shrink-0 items-center gap-m">
          <Skeleton className={cn(LIST_CONTROL, "w-11 sm:hidden")} />
          {Array.from({ length: filters }, (_, index) => (
            <Skeleton
              key={index}
              className={cn(LIST_CONTROL, "max-sm:hidden", ["w-40", "w-9", "w-44"][index % 3])}
            />
          ))}
        </div>
      </div>

      <div className="bg-card relative min-h-0 flex-1 overflow-hidden corner-m edge-s">
        <div className="flex edge-b-s" style={{ height: HEADER_HEIGHT }}>
          {isPlanning && <div className="w-40 shrink-0 edge-r-s" />}
          <div className="grid min-w-0 flex-1 grid-cols-[repeat(11,minmax(4rem,1fr))]">
            {Array.from({ length: DAY_COUNT }, (_, day) => (
              <div key={day} className="flex flex-col items-center justify-end gap-xs pb-m">
                <Skeleton className="h-3 w-7" />
                <Skeleton className="h-4 w-5" />
              </div>
            ))}
          </div>
        </div>
        {Array.from({ length: rows }, (_, row) => {
          const { from, length } = skeletonBarAt(row);
          return (
            <div
              key={row}
              className={cn("flex", isPlanning && "edge-b-s last:edge-b-none")}
              style={{ height: rowHeight }}
            >
              {isPlanning && (
                <div className="flex w-40 shrink-0 items-center edge-r-s px-l">
                  <Skeleton className={cn("h-4", ["w-24", "w-20", "w-28"][row % 3])} />
                </div>
              )}
              <div className="relative grid min-w-0 flex-1 grid-cols-[repeat(11,minmax(4rem,1fr))] items-center">
                <Skeleton
                  className="mx-xs h-7 corner-s"
                  style={{ gridColumn: `${from + 1} / span ${length}` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * The bars alone, over a grid already drawn whose reservations are still on
 * their way (the calendar's first load): one bar a lane, placed in the share
 * of the width the visible days take.
 */
export const TimelineBarsSkeleton = ({ rowHeight, rows }: { rowHeight: number; rows: number }) => (
  <div aria-hidden className="relative">
    {Array.from({ length: rows }, (_, row) => {
      const { from, length } = skeletonBarAt(row);
      return (
        <Skeleton
          key={row}
          className="absolute h-7 corner-s"
          style={{
            top: row * rowHeight + (rowHeight - 28) / 2,
            left: `calc(${(from / DAY_COUNT) * 100}% + 4px)`,
            width: `calc(${(length / DAY_COUNT) * 100}% - 8px)`,
          }}
        />
      );
    })}
  </div>
);

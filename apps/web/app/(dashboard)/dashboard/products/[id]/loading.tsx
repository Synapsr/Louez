import { Skeleton } from "@louez/ui";

import {
  FiguresSkeleton,
  SegmentedTabsSkeleton,
} from "@/components/dashboard/shared/page-skeletons";

import { TimelineSkeleton } from "../../reservations/calendar/timeline-skeleton";

// The figures' own grid (product-stats-section-view.tsx, layout "line").
const FIGURES_GRID =
  "grid-cols-2 gap-x-xxl gap-y-xl @min-[56rem]/figures:grid-cols-4 @min-[56rem]/figures:gap-x-zero";
const FIGURE_CELL =
  "@min-[56rem]/figures:edge-l-s @min-[56rem]/figures:px-xxl @min-[56rem]/figures:first:edge-l-none @min-[56rem]/figures:first:ps-zero @min-[56rem]/figures:last:pe-zero";

const FIGURE_DETAILS =
  "flex flex-col items-start gap-s @min-[34rem]/figures:flex-row @min-[34rem]/figures:items-end @min-[34rem]/figures:justify-between @min-[34rem]/figures:gap-l";

const Figures = () => (
  <FiguresSkeleton
    chart
    detailLines={2}
    className={FIGURES_GRID}
    itemClassName={FIGURE_CELL}
    detailsClassName={FIGURE_DETAILS}
  />
);

/**
 * The product as it opens (product-header.tsx, product-detail-tabs.tsx): the
 * way back, the photo, the name with its status and dates, the storefront
 * link and the menu; the figures under them; the tabs; then the first tab,
 * the planning of its reservations.
 */
export default function ProductDetailLoading() {
  return (
    <div className="space-y-xl sm:space-y-xxl">
      {/* The place of the header's compact copy, which sticks once the page scrolls */}
      <div className="-mt-(--dashboard-gutter) h-0" />
      <div className="flex flex-col gap-l sm:grid sm:grid-cols-[auto_auto_minmax(0,1fr)_auto] sm:items-center sm:gap-x-l sm:gap-y-l">
        <div className="flex min-w-0 items-start gap-m sm:contents">
          <Skeleton className="-ml-m mt-xxs size-9 shrink-0 sm:mt-zero" />
          <Skeleton className="aspect-4/3 h-11 shrink-0 corner-m sm:h-14" />
          <div className="min-w-0 flex-1 space-y-xs">
            <div className="flex flex-wrap items-center gap-x-l gap-y-s">
              {/* A name often takes two lines on a phone */}
              <div className="space-y-xs max-sm:basis-full">
                <Skeleton className="h-6 w-full sm:h-8 sm:w-96" />
                <Skeleton className="h-6 w-24 sm:hidden" />
              </div>
              <Skeleton className="h-6 w-20 corner-full" />
              <div className="ms-auto flex shrink-0 items-center gap-m max-sm:basis-full max-sm:justify-end sm:hidden">
                <Skeleton className="size-11" />
                <Skeleton className="size-11" />
              </div>
            </div>
            <Skeleton className="h-3.5 w-72 max-w-full" />
          </div>
        </div>

        <div className="flex items-center gap-m max-sm:hidden sm:ms-xs">
          <Skeleton className="h-9 w-44" />
          <Skeleton className="size-9" />
        </div>

        <div className="@container/figures max-sm:hidden sm:col-span-full sm:mt-[calc(var(--space-xl)+var(--space-xs))]">
          <Figures />
        </div>
      </div>

      <div className="@container/figures edge-t-s pt-l sm:hidden">
        <Figures />
      </div>

      <div className="space-y-xl sm:space-y-l">
        <SegmentedTabsSkeleton className="w-full max-w-md pointer-coarse:h-13" />
        <TimelineSkeleton
          variant="planning"
          start={<SegmentedTabsSkeleton className="w-38 sm:w-80" />}
          filters={1}
          rows={6}
        />
      </div>
    </div>
  );
}

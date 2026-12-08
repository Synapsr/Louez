import { Card, CardPanel, Skeleton } from "@louez/ui";

/**
 * Locale number format of the analytics figures ("1 418", "10,3 %" in French).
 * French groups thousands with a narrow no-break space (U+202F) that the
 * dashboard font draws about 2 px wide, so "1 418" read as "1418"; the regular
 * no-break space keeps the figure readable and still never wraps.
 */
export const createAnalyticsNumberFormat = (locale: string, options?: Intl.NumberFormatOptions) => {
  const numberFormat = new Intl.NumberFormat(locale, options);
  return (value: number) => numberFormat.format(value).replace(/\u202f/g, "\u00a0");
};

/**
 * Same rhythm as the home KPIs: two columns on phones, four once the page is
 * 48rem wide (`lg` with the sidebar folded). By the page's width, not the
 * screen's: with the assistant panel open four cards cut their titles.
 */
export const STATS_GRID_CLASS_NAME = "grid grid-cols-2 gap-3 sm:gap-4 @3xl/analytics:grid-cols-4";

function StatCardSkeleton() {
  return (
    <Card>
      <CardPanel className="flex flex-col gap-3 p-3 sm:p-4">
        <div className="flex items-start justify-between gap-1.5 sm:gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="size-8 rounded-lg" />
        </div>
        <div className="space-y-1">
          <Skeleton className="h-7 w-20" />
          <Skeleton className="h-3 w-24" />
        </div>
      </CardPanel>
    </Card>
  );
}

/** Suspense fallback of both analytics KPI rows (sales and traffic). */
export function StatsGridSkeleton() {
  return (
    <div className={STATS_GRID_CLASS_NAME}>
      {Array.from({ length: 4 }, (_, index) => (
        <StatCardSkeleton key={index} />
      ))}
    </div>
  );
}

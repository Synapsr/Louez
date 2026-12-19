import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/**
 * The departure and return compared, as the page lands (comparison-view.tsx):
 * the way back, the title, who did each inspection and when; then the items
 * on the left and, beside them, the chosen item's two sides with their
 * photos.
 */
export default function InspectionComparisonLoading() {
  return (
    <div aria-busy="true" className="space-y-xxl">
      <div className="-mb-l">
        <Skeleton className="h-5 w-40" />
      </div>
      <PageHeaderSkeleton />
      <div className="space-y-s">
        <Skeleton className="h-4 w-64 max-w-full" />
        <Skeleton className="h-4 w-56 max-w-full" />
      </div>

      <div className="grid gap-xl md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:gap-xxl">
        {/* The items */}
        <div className="-mx-l flex gap-xs overflow-hidden px-l md:mx-zero md:block md:space-y-xxs md:px-zero">
          {range(5).map((item) => (
            <div
              key={item}
              className="flex shrink-0 items-center gap-m corner-m px-m py-s md:shrink"
            >
              <div className="min-w-0 flex-1 space-y-xs">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3.5 w-20" />
              </div>
            </div>
          ))}
        </div>

        {/* The chosen item, departure beside return */}
        <section className="min-w-0 space-y-l">
          <Skeleton className="h-5 w-48" />
          <div className="grid gap-xl sm:grid-cols-2">
            {range(2).map((side) => (
              <div key={side} className="min-w-0 space-y-s">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="aspect-[4/3] w-full corner-l" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

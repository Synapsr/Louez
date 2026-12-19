import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

/** A field: its label over its input. */
const FieldSkeleton = ({ label = "w-20" }: { label?: string }) => (
  <div className="space-y-m">
    <Skeleton className={cn("h-4", label)} />
    <Skeleton className="h-10 w-full corner-l" />
  </div>
);

/**
 * The new reservation as it opens (new-reservation-form.tsx): the title; on
 * the left When (the two dates and the quick durations), What (the products'
 * box), For whom (the customer and its add button), then the hand-over and
 * the notes; the summary and its buttons on the right, under the form on a
 * phone.
 */
export default function NewReservationLoading() {
  return (
    <div aria-busy="true" className="space-y-xxl">
      <PageHeaderSkeleton />

      <div className="flex flex-col gap-xxl lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1 space-y-xxl">
          {/* When */}
          <section className="space-y-l">
            <Skeleton className="h-5 w-16" />
            <div className="grid gap-xxl sm:grid-cols-2">
              <FieldSkeleton />
              <FieldSkeleton />
            </div>
            <div className="flex flex-wrap gap-s">
              {["w-20", "w-16", "w-18", "w-18"].map((width, index) => (
                <Skeleton key={index} className={cn("h-8 corner-full", width)} />
              ))}
            </div>
          </section>

          {/* What */}
          <section className="space-y-l edge-t-s pt-xxl">
            <Skeleton className="h-5 w-14" />
            <Skeleton className="h-48 w-full corner-l" />
          </section>

          {/* For whom */}
          <section className="space-y-l edge-t-s pt-xxl">
            <Skeleton className="h-5 w-24" />
            <div className="flex flex-col gap-m sm:flex-row">
              <Skeleton className="h-10 flex-1 corner-full" />
              <Skeleton className="h-10 w-full corner-full sm:w-48" />
            </div>
          </section>

          {/* The hand-over and the notes */}
          <section className="space-y-s edge-t-s pt-xxl">
            <Skeleton className="h-14 w-full corner-l" />
            <Skeleton className="h-11 w-full corner-l" />
          </section>
        </div>

        {/* The summary */}
        <aside className="w-full shrink-0 space-y-l lg:w-80 xl:w-88">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-4 w-56" />
          <div className="space-y-l edge-t-s pt-l">
            <div className="flex justify-between">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-14" />
            </div>
          </div>
          <div className="space-y-m edge-t-s pt-l">
            <div className="flex justify-between">
              <Skeleton className="h-5 w-12" />
              <Skeleton className="h-5 w-16" />
            </div>
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-10 w-full corner-m" />
          </div>
          <div className="space-y-m edge-t-s pt-xl">
            <Skeleton className="h-4 w-52" />
            <Skeleton className="h-10 w-full corner-full" />
            <Skeleton className="h-10 w-full corner-full" />
          </div>
        </aside>
      </div>
    </div>
  );
}

import { Skeleton } from "@louez/ui";

/**
 * The inspection's outline while it loads, so the click on Start answers at
 * once: the way back and the title, then the items with their state.
 */
export default function InspectionLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="flex items-center gap-m">
        <Skeleton className="size-9 shrink-0" />
        <div className="flex min-w-0 flex-1 items-center gap-l">
          <Skeleton className="h-8 w-56 max-w-full" />
          <Skeleton className="h-6 w-24" />
        </div>
        <Skeleton className="h-9 w-28 shrink-0" />
      </div>

      <div className="mt-xl space-y-l">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-4 w-80 max-w-full" />
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="flex items-center gap-l py-l edge-t-s first:edge-t-none"
          >
            <Skeleton className="aspect-4/3 h-10 shrink-0 corner-s" />
            <div className="min-w-0 flex-1 space-y-s">
              <Skeleton className="h-4 w-56 max-w-full" />
              <Skeleton className="h-4 w-20" />
            </div>
            <Skeleton className="h-9 w-56 shrink-0 corner-m" />
          </div>
        ))}
      </div>
    </div>
  );
}

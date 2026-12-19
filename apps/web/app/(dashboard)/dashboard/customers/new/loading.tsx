import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

/** One flat section of the form, a hairline between two of them. */
const SectionSkeleton = ({ children }: { children: React.ReactNode }) => (
  <div className="min-w-0 space-y-l edge-t-s border-border pt-xxl first:edge-t-none first:pt-zero">
    {children}
  </div>
);

/**
 * The new-customer form's outline while it loads: back and title, the
 * details, the notes, the actions. Without it, the list's skeleton showed
 * on the way to the form.
 */
export default function NewCustomerLoading() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-xxl">
      {/* Back, title and description */}
      <div className="flex items-center gap-l">
        <Skeleton className="size-9 shrink-0 corner-m pointer-coarse:size-11" />
        <PageHeaderSkeleton className="min-w-0 flex-1" />
      </div>

      <div className="flex flex-col gap-xxl">
        {/* The details: the essentials */}
        <SectionSkeleton>
          <Skeleton className="h-5 w-32" />
          <div className="grid gap-xl sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-m">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-9 w-full" />
              </div>
            ))}
          </div>
        </SectionSkeleton>

        {/* Internal notes */}
        <SectionSkeleton>
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-4 w-64 max-w-full" />
          <Skeleton className="h-24 w-full" />
        </SectionSkeleton>

        {/* Cancel, create */}
        <div className="flex justify-end gap-l">
          <Skeleton className="h-9 w-24 pointer-coarse:h-11 max-md:flex-1" />
          <Skeleton className="h-9 w-36 pointer-coarse:h-11 max-md:flex-1" />
        </div>
      </div>
    </div>
  );
}

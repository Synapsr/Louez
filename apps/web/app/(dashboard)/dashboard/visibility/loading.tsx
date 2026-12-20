import { Card, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/**
 * Se faire connaître as it lands (visibility-guide.tsx): the title in its
 * reading column, the results, then the steps, one numbered row each.
 */
export default function VisibilityLoading() {
  return (
    <div aria-busy="true" className="mx-auto max-w-3xl space-y-xxl">
      <PageHeaderSkeleton description={false} />

      <Skeleton className="h-28 w-full corner-xl" />

      <section className="min-w-0 space-y-l edge-t-s border-border pt-xxl">
        <div className="space-y-s">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Card className="divide-y overflow-hidden">
          {range(5).map((step) => (
            <div key={step} className="flex items-center gap-l px-xl py-l">
              <Skeleton className="size-6 shrink-0 corner-full" />
              <div className="min-w-0 flex-1 space-y-s">
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-3.5 w-72 max-w-full" />
              </div>
            </div>
          ))}
        </Card>
      </section>
    </div>
  );
}

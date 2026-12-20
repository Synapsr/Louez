import { Card, CardContent, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

/** A section of the form: its title, then what it holds. */
const SectionSkeleton = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="space-y-l edge-t-s pt-xxl first:edge-t-none first:pt-zero">
    <Skeleton className={cn("h-5", title)} />
    {children}
  </section>
);

/** A field: its label over its input. */
const FieldSkeleton = ({ input = "h-10" }: { input?: string }) => (
  <div className="space-y-m">
    <Skeleton className="h-4 w-24" />
    <Skeleton className={cn("w-full corner-l", input)} />
  </div>
);

/**
 * A new product as the form opens (product-form.tsx, create mode): the title
 * and the templates button; on the left the flat sections (photos and
 * details, price, stock); on the right the publication and the product as
 * the catalogue will show it, under the form on a phone.
 */
export default function NewProductLoading() {
  return (
    <div aria-busy="true" className="space-y-xxl">
      <PageHeaderSkeleton actions={["w-32"]} />

      <div className="flex flex-col gap-xxl lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1 space-y-xxl">
          <SectionSkeleton title="w-20">
            {/* The photo and video tiles */}
            <div className="flex gap-l">
              <Skeleton className="size-24 corner-l" />
              <Skeleton className="size-24 corner-l" />
            </div>
            <div className="grid gap-xl sm:grid-cols-2">
              <FieldSkeleton />
              <FieldSkeleton />
            </div>
            <FieldSkeleton input="h-21" />
          </SectionSkeleton>
          <SectionSkeleton title="w-20">
            <div className="grid gap-xl sm:grid-cols-2">
              <FieldSkeleton />
              <FieldSkeleton />
            </div>
          </SectionSkeleton>
          <SectionSkeleton title="w-16">
            <Skeleton className="h-20 w-full corner-l" />
          </SectionSkeleton>
        </div>

        <aside className="w-full shrink-0 space-y-xxl lg:w-80 xl:w-88">
          {/* Publication: active or draft */}
          <div className="space-y-m">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-9 w-full corner-full" />
            <Skeleton className="h-3.5 w-32" />
          </div>
          <Card>
            <Skeleton className="aspect-square w-full corner-b-none" />
            <CardContent className="space-y-s p-l">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/3" />
            </CardContent>
          </Card>
          <div className="space-y-s">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-2/3" />
          </div>
        </aside>
      </div>
    </div>
  );
}

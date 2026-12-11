import { Card, CardContent, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

const MODES = ["optional", "recommended", "required"];

/**
 * The advisor page's shape: its heading, then the settings column (status
 * card, booking mode, instructions) beside the storefront preview from `lg`.
 */
const AdvisorLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-xl sm:space-y-xxl">
    <PageHeaderSkeleton />

    <div className="flex flex-col gap-xxl lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
      <div className="min-w-0 space-y-xxl">
        <Card>
          <CardContent className="space-y-xxl p-xl sm:p-xxl">
            <div className="flex items-start gap-l">
              <Skeleton className="size-12 shrink-0 corner-full" />
              <div className="min-w-0 flex-1 space-y-m">
                <Skeleton className="h-5 w-52 max-w-full" />
                <div className="flex flex-wrap gap-m">
                  <Skeleton className="h-8 w-36" />
                  <Skeleton className="h-8 w-44" />
                </div>
              </div>
              <Skeleton className="h-6 w-11 shrink-0 corner-full" />
            </div>
            <div className="flex items-center justify-between gap-xl edge-t-s pt-xl">
              <div className="space-y-s">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-16" />
              </div>
              <Skeleton className="h-9 w-24" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-xxl p-xl sm:p-xxl">
            <div className="space-y-l">
              <div className="space-y-s">
                <Skeleton className="h-5 w-56 max-w-full" />
                <Skeleton className="h-4 w-80 max-w-full" />
              </div>
              {MODES.map((mode) => (
                <Skeleton key={mode} className="h-16 w-full corner-m" />
              ))}
            </div>
            <div className="space-y-l edge-t-s pt-xxl">
              <div className="space-y-s">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-4 w-full max-w-md" />
              </div>
              <Skeleton className="h-32 w-full corner-m" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="hidden min-w-0 space-y-l lg:block">
        <Skeleton className="h-10 w-full corner-m" />
        <Skeleton className="h-[36rem] w-full corner-xl" />
      </div>
    </div>
  </div>
);

export default AdvisorLoading;

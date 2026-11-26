import { Card, CardContent, Skeleton } from "@louez/ui";

const MODES = ["optional", "recommended", "required"];

/**
 * The advisor page's shape: its heading, then the settings column (status
 * card, booking mode, instructions) beside the storefront preview from `lg`.
 */
const AdvisorLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-4 sm:space-y-6">
    <div className="space-y-1">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-4 w-[36rem] max-w-full" />
    </div>

    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
      <div className="min-w-0 space-y-6">
        <Card>
          <CardContent className="space-y-5 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <Skeleton className="size-12 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-5 w-52 max-w-full" />
                <div className="flex flex-wrap gap-2">
                  <Skeleton className="h-8 w-36" />
                  <Skeleton className="h-8 w-44" />
                </div>
              </div>
              <Skeleton className="h-6 w-11 shrink-0 rounded-full" />
            </div>
            <div className="flex items-center justify-between gap-4 border-t pt-4">
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-4 w-16" />
              </div>
              <Skeleton className="h-9 w-24" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-6 p-4 sm:p-6">
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Skeleton className="h-5 w-56 max-w-full" />
                <Skeleton className="h-4 w-80 max-w-full" />
              </div>
              {MODES.map((mode) => (
                <Skeleton key={mode} className="h-16 w-full rounded-lg" />
              ))}
            </div>
            <div className="space-y-3 border-t pt-6">
              <div className="space-y-1.5">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-4 w-full max-w-md" />
              </div>
              <Skeleton className="h-32 w-full rounded-lg" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="hidden min-w-0 space-y-3 lg:block">
        <Skeleton className="h-10 w-full rounded-lg" />
        <Skeleton className="h-[36rem] w-full rounded-2xl" />
      </div>
    </div>
  </div>
);

export default AdvisorLoading;

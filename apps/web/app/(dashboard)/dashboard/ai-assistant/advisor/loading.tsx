import { Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

const MODES = ["optional", "recommended", "required"];

/**
 * The advisor page's shape: its heading, then the settings (state
 * and its buttons, booking mode, instructions, personalisation) in one column.
 */
const AdvisorLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-xl sm:space-y-xxl">
    <PageHeaderSkeleton />

    <div className="min-w-0 space-y-xxl">
      {/* State and switch, then its buttons */}
      <div className="space-y-l">
        <div className="flex items-start gap-l">
          <Skeleton className="h-5 w-44 max-w-full flex-1 sm:flex-none" />
          <Skeleton className="ms-auto h-6 w-11 shrink-0 corner-full" />
        </div>
        <div className="flex gap-m">
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-9 w-48" />
        </div>
      </div>

      {/* Booking mode */}
      <div className="space-y-l edge-t-s border-border pt-xxl">
        <div className="space-y-s">
          <Skeleton className="h-5 w-56 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="grid gap-m sm:grid-cols-3">
          {MODES.map((mode) => (
            <Skeleton key={mode} className="h-52 w-full corner-m" />
          ))}
        </div>
      </div>

      {/* Instructions */}
      <div className="space-y-l edge-t-s border-border pt-xxl">
        <div className="space-y-s">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-full max-w-md" />
        </div>
        <Skeleton className="h-40 w-full corner-m" />
      </div>
    </div>
  </div>
);

export default AdvisorLoading;

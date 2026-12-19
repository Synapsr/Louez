import { Card, CardContent, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

/**
 * The voice agent page's shape: its heading, the status card (switch, the
 * number, the credits band), then the role and transfer settings.
 */
const VoiceLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-xl sm:space-y-xxl">
    <PageHeaderSkeleton />

    <Card>
      <CardContent className="space-y-xl p-xl sm:p-xxl">
        <div className="flex items-start gap-l">
          <Skeleton className="size-12 shrink-0 corner-full" />
          <div className="min-w-0 flex-1 space-y-m">
            <Skeleton className="h-5 w-48 max-w-full" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
          <Skeleton className="h-6 w-11 shrink-0 corner-full" />
        </div>
        <Skeleton className="h-28 w-full corner-l" />
        <Skeleton className="h-12 w-full corner-l" />
      </CardContent>
    </Card>

    <Card>
      <CardContent className="space-y-xxl p-xl sm:p-xxl">
        <Skeleton className="h-6 w-40" />
        <div className="space-y-l">
          <div className="space-y-s">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <div className="grid gap-l sm:grid-cols-2">
            <Skeleton className="h-20 corner-m" />
            <Skeleton className="h-20 corner-m" />
          </div>
        </div>
        <div className="space-y-l edge-t-s pt-xxl">
          <div className="space-y-s">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-4 w-96 max-w-full" />
          </div>
          <Skeleton className="h-9 w-full" />
        </div>
      </CardContent>
    </Card>
  </div>
);

export default VoiceLoading;

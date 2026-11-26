import { Card, CardContent, Skeleton } from "@louez/ui";

/**
 * The voice agent page's shape: its heading, the status card (switch, the
 * number, the credits band), then the role and transfer settings.
 */
const VoiceLoading = () => (
  <div aria-busy="true" className="mx-auto w-full max-w-5xl min-w-0 space-y-4 sm:space-y-6">
    <div className="space-y-1">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-4 w-[40rem] max-w-full" />
    </div>

    <Card>
      <CardContent className="space-y-4 p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-48 max-w-full" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
          <Skeleton className="h-6 w-11 shrink-0 rounded-full" />
        </div>
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-12 w-full rounded-xl" />
      </CardContent>
    </Card>

    <Card>
      <CardContent className="space-y-5 p-4 sm:p-6">
        <Skeleton className="h-6 w-40" />
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-20 rounded-lg" />
            <Skeleton className="h-20 rounded-lg" />
          </div>
        </div>
        <div className="space-y-3 border-t pt-5">
          <div className="space-y-1.5">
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

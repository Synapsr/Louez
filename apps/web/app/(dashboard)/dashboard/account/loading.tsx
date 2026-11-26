import { Card, CardContent, CardHeader, Skeleton } from "@louez/ui";

const CardHeaderSkeleton = () => (
  <CardHeader>
    <Skeleton className="h-5 w-44" />
    <Skeleton className="h-4 w-64 max-w-full" />
  </CardHeader>
);

/** The account page's shape: one centred column, the profile card, then the cards below it. */
const AccountLoading = () => (
  <div className="mx-auto w-full max-w-3xl space-y-6">
    <div className="space-y-1">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-72 max-w-full" />
    </div>

    <Card>
      <CardHeaderSkeleton />
      <CardContent className="space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <Skeleton className="h-9 w-32 rounded-lg" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-9 w-full" />
        </div>
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-16 w-full rounded-xl" />
      </CardContent>
    </Card>

    {["sign-in", "passkeys", "shortcuts"].map((card) => (
      <Card key={card}>
        <CardHeaderSkeleton />
        <CardContent className="space-y-3">
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
        </CardContent>
      </Card>
    ))}
  </div>
);

export default AccountLoading;

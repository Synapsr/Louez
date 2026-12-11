import { Card, CardContent, CardHeader, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

const CardHeaderSkeleton = () => (
  <CardHeader>
    <Skeleton className="h-5 w-44" />
    <Skeleton className="h-4 w-64 max-w-full" />
  </CardHeader>
);

/** The account page's shape: one centred column, the profile card, then the cards below it. */
const AccountLoading = () => (
  <div className="mx-auto w-full max-w-3xl space-y-xxl">
    <PageHeaderSkeleton size="page" />

    <Card>
      <CardHeaderSkeleton />
      <CardContent className="space-y-xxl">
        <div className="flex items-center gap-xl">
          <Skeleton className="size-12 shrink-0 corner-full" />
          <Skeleton className="h-9 w-32 corner-m" />
        </div>
        <div className="space-y-m">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-9 w-full" />
        </div>
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-16 w-full corner-l" />
      </CardContent>
    </Card>

    {["sign-in", "passkeys", "shortcuts"].map((card) => (
      <Card key={card}>
        <CardHeaderSkeleton />
        <CardContent className="space-y-l">
          <Skeleton className="h-12 w-full corner-m" />
          <Skeleton className="h-12 w-full corner-m" />
        </CardContent>
      </Card>
    ))}
  </div>
);

export default AccountLoading;

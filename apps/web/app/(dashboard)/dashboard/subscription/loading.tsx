import { Card, CardContent, CardHeader, Skeleton } from "@louez/ui";
import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

/** The subscription page's shape: title, the current plan and its usage, the plan cards. */
const SubscriptionLoading = () => (
  <div className="space-y-[calc(var(--space-xxl)*4/3)]">
    <PageHeaderSkeleton actions={1} />

    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-56" />
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-l md:grid-cols-4">
          {["usage-1", "usage-2", "usage-3", "usage-4"].map((usage) => (
            <Skeleton key={usage} className="h-12 corner-m" />
          ))}
        </div>
      </CardContent>
    </Card>

    <div className="flex justify-center">
      <Skeleton className="h-9 w-56 corner-m" />
    </div>

    <div className="grid gap-xl md:grid-cols-2">
      {["plan-1", "plan-2"].map((plan) => (
        <Card key={plan}>
          <CardHeader className="space-y-m">
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-9 w-32 corner-s" />
          </CardHeader>
          <CardContent className="space-y-l">
            {["feature-1", "feature-2", "feature-3", "feature-4", "feature-5"].map((feature) => (
              <Skeleton key={feature} className="h-4 w-full max-w-64" />
            ))}
            <Skeleton className="mt-m h-10 w-full" />
          </CardContent>
        </Card>
      ))}
    </div>
  </div>
);

export default SubscriptionLoading;

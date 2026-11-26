import { Card, CardContent, CardHeader, Skeleton } from "@louez/ui";

/** The subscription page's shape: title, the current plan and its usage, the plan cards. */
const SubscriptionLoading = () => (
  <div className="space-y-8">
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <Skeleton className="h-9 w-24 shrink-0" />
    </div>

    <Card>
      <CardHeader>
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-56" />
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {["usage-1", "usage-2", "usage-3", "usage-4"].map((usage) => (
            <Skeleton key={usage} className="h-12 rounded-lg" />
          ))}
        </div>
      </CardContent>
    </Card>

    <div className="flex justify-center">
      <Skeleton className="h-9 w-56 rounded-lg" />
    </div>

    <div className="grid gap-4 md:grid-cols-2">
      {["plan-1", "plan-2"].map((plan) => (
        <Card key={plan}>
          <CardHeader className="space-y-2">
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-9 w-32 rounded-md" />
          </CardHeader>
          <CardContent className="space-y-3">
            {["feature-1", "feature-2", "feature-3", "feature-4", "feature-5"].map((feature) => (
              <Skeleton key={feature} className="h-4 w-full max-w-64" />
            ))}
            <Skeleton className="mt-2 h-10 w-full" />
          </CardContent>
        </Card>
      ))}
    </div>
  </div>
);

export default SubscriptionLoading;

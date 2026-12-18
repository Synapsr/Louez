import { Card, CardHeader, CardPanel, Skeleton } from "@louez/ui";
import { cn } from "@louez/utils";

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/** A home card's head (`DashboardSectionCard`, compact): the title and its action. */
const CardHeadSkeleton = ({ title, action }: { title: string; action: string }) => (
  <CardHeader className="flex flex-row items-center gap-l p-l pb-l sm:pb-l">
    <div className="min-w-0 flex-1">
      <Skeleton className={cn("h-5", title)} />
    </div>
    <Skeleton className={cn("h-6 shrink-0 corner-full", action)} />
  </CardHeader>
);

/**
 * The home as it lands (home-view.tsx): the greeting over the store's
 * address, the month's figures beside them, then the two cards side by side
 * once the content is 55rem wide, the requests waiting an answer (a photo,
 * the customer and the dates, the amount) and today (the week's days, then
 * the day's departures and returns).
 */
export const DashboardHomeSkeleton = () => (
  <div
    aria-busy="true"
    className="@container/home md:-mb-[calc(var(--space-xxl)-var(--dashboard-gutter))]"
  >
    <div className="flex flex-col gap-xl sm:gap-xxl @min-[55rem]/home:min-h-[max(34rem,calc(100svh-5rem-2*var(--dashboard-gutter)))]">
      <div className="flex flex-wrap items-center justify-between gap-x-xxl gap-y-xl">
        <div className="flex min-w-0 flex-col gap-xl">
          <Skeleton className="h-6 w-56 sm:h-6.5 sm:w-64" />
          <Skeleton className="h-9 w-80 max-w-full corner-l sm:w-md" />
        </div>
        {/* This month: its title over three figures */}
        <div className="flex flex-col gap-m">
          <Skeleton className="h-5 w-28" />
          <div className="flex flex-col gap-m sm:flex-row sm:gap-x-xxl">
            {["w-52", "w-28", "w-28"].map((width, index) => (
              <div key={index} className="space-y-xs">
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className={cn("h-7", width)} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-xl @min-[55rem]/home:min-h-[30rem] @min-[55rem]/home:grow @min-[55rem]/home:basis-0 @min-[55rem]/home:grid-cols-2 @min-[55rem]/home:grid-rows-[minmax(0,1fr)] lg:gap-xxl">
        <Card className="flex min-w-0 flex-col @min-[55rem]/home:min-h-0">
          <CardHeadSkeleton title="w-40" action="w-24" />
          <CardPanel className="flex-1 p-l pt-zero">
            <div className="-mx-m space-y-xxs @max-[55rem]/home:[&>*:nth-child(n+4)]:hidden">
              {range(6).map((row) => (
                <div key={row} className="flex items-center gap-l px-m py-l">
                  <Skeleton className="aspect-4/3 h-10 shrink-0 corner-l" />
                  <div className="min-w-0 flex-1">
                    <div className="flex h-5 items-center">
                      <Skeleton
                        className={cn("h-4 max-w-full", ["w-48", "w-40", "w-52"][row % 3])}
                      />
                    </div>
                    <div className="flex h-5 items-center">
                      <Skeleton className="h-3.5 w-36 max-w-full" />
                    </div>
                  </div>
                  <Skeleton className="h-4 w-16 shrink-0" />
                </div>
              ))}
            </div>
            {/* Stacked, the card shows three requests and « See more » */}
            <div className="flex h-11 items-center @min-[55rem]/home:hidden">
              <Skeleton className="h-4 w-24" />
            </div>
          </CardPanel>
        </Card>

        <Card className="flex min-w-0 flex-col @min-[55rem]/home:min-h-0">
          <CardHeadSkeleton title="w-24" action="w-28" />
          <CardPanel className="flex flex-1 flex-col gap-l p-l pt-zero">
            {/* The week, one tile a day */}
            <div className="grid grid-cols-7 gap-xs px-xl">
              {range(7).map((day) => (
                <Skeleton key={day} className="h-16 corner-m" />
              ))}
            </div>
            {range(3).map((row) => (
              <div key={row} className="flex items-center gap-l py-s">
                <Skeleton className="aspect-4/3 h-10 shrink-0 corner-l" />
                <div className="min-w-0 flex-1 space-y-s">
                  <Skeleton className={cn("h-4 max-w-full", ["w-44", "w-36", "w-48"][row % 3])} />
                  <Skeleton className="h-3.5 w-32 max-w-full" />
                </div>
              </div>
            ))}
          </CardPanel>
        </Card>
      </div>
    </div>
  </div>
);

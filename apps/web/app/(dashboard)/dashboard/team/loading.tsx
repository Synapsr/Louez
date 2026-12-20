import { Card, Skeleton } from "@louez/ui";
import { PageHeader, PageHeaderActions, PageHeaderContent } from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

/**
 * The team as it lands (team-page-content.tsx): the title with the invite
 * field and its button beside it, one row per member and invitation (the
 * avatar, the name over the e-mail, the role, the menu), then the reminder
 * about Google access.
 */
const TeamLoading = () => (
  <div aria-busy="true" className="mx-auto max-w-3xl space-y-xl sm:space-y-xxl">
    <PageHeader>
      <PageHeaderContent>
        <Skeleton className="h-7 w-32 sm:h-8" />
        <Skeleton className="h-4 w-64 max-w-full sm:h-5" />
      </PageHeaderContent>
      <PageHeaderActions className="w-full sm:w-auto">
        <div className="flex w-full items-start gap-s sm:w-80">
          <Skeleton className="h-9 min-w-0 flex-1 corner-full" />
          <Skeleton className="h-9 w-20 shrink-0 corner-full" />
        </div>
      </PageHeaderActions>
    </PageHeader>

    <Card className="@container/team min-w-0 overflow-hidden">
      <div className="divide-y divide-border/70">
        {["w-32", "w-56", "w-48", "w-36"].map((name, row) => (
          <div key={row} className="flex items-center gap-l px-xl py-l sm:px-xxl @md/team:gap-xl">
            <Skeleton className="size-9 shrink-0 corner-full" />
            {/* Narrow, the e-mail, the date and the role each take a line */}
            <div className="min-w-0 flex-1 space-y-s">
              <Skeleton className={cn("h-4 max-w-full", name)} />
              <Skeleton className="h-3.5 w-40 max-w-full @md/team:w-64" />
              <Skeleton className="h-3.5 w-36 @md/team:hidden" />
              <Skeleton className="h-6 w-24 corner-full @md/team:hidden" />
            </div>
            <Skeleton className="hidden h-6 w-24 shrink-0 corner-full @md/team:block" />
            <Skeleton className="size-8 shrink-0" />
          </div>
        ))}
      </div>
    </Card>

    <div className="space-y-s px-xs">
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  </div>
);

export default TeamLoading;

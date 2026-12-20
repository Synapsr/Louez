import type { ReactNode } from "react";

import {
  PageHeader,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

export const MultiStorePageShell = ({
  title,
  description,
  titleBadge,
  periodFilter,
  children,
}: {
  title: string;
  description: string;
  /** Beside the title, e.g. ExtraFeatureBadge when the plan lacks the view. */
  titleBadge?: ReactNode;
  periodFilter?: ReactNode;
  children: ReactNode;
}) => (
  <div className="space-y-xl sm:space-y-xxl">
    {/* Same title block as the dashboard pages (Analyses, Clients…). */}
    <PageHeader className="flex-col flex-nowrap items-stretch sm:flex-row sm:items-center sm:gap-xl">
      <PageHeaderContent>
        <div className="flex min-w-0 items-center gap-m">
          <PageHeaderTitle className="min-w-0 truncate">{title}</PageHeaderTitle>
          {titleBadge}
        </div>
        <PageHeaderDescription className="sm:text-body-l">{description}</PageHeaderDescription>
      </PageHeaderContent>
      {periodFilter}
    </PageHeader>
    {children}
  </div>
);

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
  periodFilter,
  children,
}: {
  title: string;
  description: string;
  periodFilter?: ReactNode;
  children: ReactNode;
}) => (
  <div className="space-y-xl sm:space-y-xxl">
    {/* Same title block as the dashboard pages (Analyses, Clients…). */}
    <PageHeader className="flex-col flex-nowrap items-stretch sm:flex-row sm:items-center sm:gap-xl">
      <PageHeaderContent>
        <PageHeaderTitle className="truncate">{title}</PageHeaderTitle>
        <PageHeaderDescription className="sm:text-body-l">{description}</PageHeaderDescription>
      </PageHeaderContent>
      {periodFilter}
    </PageHeader>
    {children}
  </div>
);

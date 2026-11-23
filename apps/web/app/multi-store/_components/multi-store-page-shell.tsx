import type { ReactNode } from "react";

export const MultiStorePageShell = ({
  title,
  description,
  periodFilter,
  children,
}: {
  title: string;
  description: string;
  periodFilter: ReactNode;
  children: ReactNode;
}) => (
  <div className="space-y-4 sm:space-y-6">
    {/* Same title block as the dashboard pages (Analyses, Clients…). */}
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0 space-y-1">
        <h1 className="truncate text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
        <p className="text-muted-foreground text-sm sm:text-base">{description}</p>
      </div>
      {periodFilter}
    </div>
    {children}
  </div>
);

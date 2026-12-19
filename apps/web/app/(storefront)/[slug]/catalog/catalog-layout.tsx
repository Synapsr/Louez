"use client";
import type { ReactNode } from "react";
import { cn } from "@louez/utils";
import { StorefrontSection } from "@/components/storefront/ui/storefront-section";
import type { CatalogSort } from "@/lib/storefront/catalog.constants";
import { CatalogHeader } from "./catalog-header";
import { CatalogFiltersDrawer } from "./catalog-filters-drawer";
import { CatalogSortSelect } from "./catalog-sort-select";

export const CatalogLayout = ({
  title,
  count,
  totalCount,
  showSidebar,
  sidebar,
  activeCount,
  sort,
  onSortChange,
  activeFilters,
  children,
}: {
  title: string;
  count: number;
  totalCount: number;
  showSidebar: boolean;
  sidebar: ReactNode;
  activeCount: number;
  sort: CatalogSort;
  onSortChange: (sort: CatalogSort) => void;
  activeFilters: ReactNode;
  children: ReactNode;
}) => (
  <StorefrontSection
    spacing="tight"
    className="pb-[calc(var(--space-xxl)*4/3)] sm:pb-[calc(var(--space-xxl)*2)]"
  >
    <div className="flex flex-col gap-xxl lg:flex-row lg:gap-[calc(var(--space-xxl)*5/3)]">
      {showSidebar ? (
        <aside className="hidden w-60 shrink-0 lg:sticky lg:top-20 lg:block lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto">
          {sidebar}
        </aside>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col gap-xl sm:gap-xxl">
        <div className="flex flex-wrap items-end justify-between gap-l">
          <CatalogHeader title={title} count={count} />
          <div className="flex shrink-0 items-center gap-m">
            <CatalogFiltersDrawer
              activeCount={activeCount}
              resultCount={count}
              className={cn("h-11 shrink-0 gap-s px-l sm:h-9", showSidebar && "lg:hidden")}
            >
              {sidebar}
            </CatalogFiltersDrawer>
            {totalCount > 1 ? <CatalogSortSelect value={sort} onChange={onSortChange} /> : null}
          </div>
        </div>
        {activeFilters}
        {children}
      </div>
    </div>
  </StorefrontSection>
);

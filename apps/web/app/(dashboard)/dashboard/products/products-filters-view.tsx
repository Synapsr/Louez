"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { useTranslations } from "next-intl";
import { Badge, Tabs, TabsList, TabsTab } from "@louez/ui";
import { cn } from "@louez/utils";
import { LIST_CONTROL, ListToolbar } from "@/components/dashboard/shared/list-toolbar";
import { TimelineResetFiltersButton } from "../reservations/calendar/timeline-controls";
import { SearchInput } from "@/components/ui/search-input";
import { CategoryFilterCombobox, type CategoryFilterOption } from "./category-filter-combobox";
import { PRODUCT_STATUS_FILTERS, type ProductCounts, type ProductStatusFilter } from "./types";

export interface ProductsFiltersViewProps {
  categories: CategoryFilterOption[];
  counts: ProductCounts;
  isLoadingCategories?: boolean;
  autoFocus?: boolean;
  searchDisabled?: boolean;
  status: ProductStatusFilter;
  categoryIds: string[];
  search: string;
  setStatus: (status: ProductStatusFilter) => void;
  setCategoryIds: (ids: string[]) => void;
  setSearch: (search: string) => void;
  /** Opens the category manager from the category filter. */
  onManageCategories?: () => void;
  /** One category's ⋯ in the category filter. */
  onCategoryAction?: (action: "edit" | "delete", categoryId: string) => void;
  /** Shown at the end of the tabs row on a phone, where the row has room for it. */
  mobileTabsAction?: ReactNode;
}

export const ProductsFiltersView = ({
  categories,
  counts,
  isLoadingCategories = false,
  autoFocus = true,
  searchDisabled = false,
  status,
  categoryIds,
  search,
  setStatus,
  setCategoryIds,
  setSearch,
  onManageCategories,
  onCategoryAction,
  mobileTabsAction,
}: ProductsFiltersViewProps) => {
  const t = useTranslations("dashboard.products");
  const tabsScrollRef = useRef<HTMLDivElement>(null);

  // On a phone the tabs scroll: keep the selected one in view.
  useEffect(() => {
    const container = tabsScrollRef.current;
    const tab = container?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!container || !tab) return;
    const bounds = container.getBoundingClientRect();
    const tabBounds = tab.getBoundingClientRect();
    if (tabBounds.left < bounds.left) container.scrollLeft -= bounds.left - tabBounds.left;
    else if (tabBounds.right > bounds.right) container.scrollLeft += tabBounds.right - bounds.right;
  }, [status]);

  const statusOptions = [
    { value: "all", label: t("filters.all") },
    { value: "active", label: t("filters.active") },
    { value: "draft", label: t("filters.draft") },
    { value: "archived", label: t("filters.archived") },
  ] satisfies { value: ProductStatusFilter; label: string }[];

  // Anything away from the default list: one way back to all the products.
  const isNarrowed = status !== "all" || categoryIds.length > 0 || search !== "";
  const resetFilters = () => {
    setStatus("all");
    setCategoryIds([]);
    setSearch("");
  };

  return (
    // Two rows, as on the reservations page: the status tabs, then the bar.
    <div className="space-y-l sm:space-y-xl">
      <div className="flex w-full min-w-0 items-center gap-m">
        {/* Status filter — same underlined tabs as the reservations page,
            horizontally scrollable when overflowing */}
        <div
          ref={tabsScrollRef}
          className="-mx-xs min-w-0 max-w-full overflow-x-auto px-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <Tabs
            value={status}
            onValueChange={(value) => {
              const status = PRODUCT_STATUS_FILTERS.find((status) => status === value);
              if (status) setStatus(status);
            }}
          >
            <TabsList variant="underline">
              {statusOptions.map((option) => {
                const isActive = status === option.value;

                return (
                  <TabsTab key={option.value} value={option.value}>
                    {option.label}
                    <Badge variant={isActive ? "progress" : "expired"} size="sm">
                      {counts[option.value]}
                    </Badge>
                  </TabsTab>
                );
              })}
            </TabsList>
          </Tabs>
        </div>
        {mobileTabsAction && <div className="ms-auto shrink-0 sm:hidden">{mobileTabsAction}</div>}
      </div>

      {/* What narrows the list, from the search to the way back. */}
      <ListToolbar>
        <SearchInput
          disabled={searchDisabled}
          enableShortcut={!searchDisabled}
          // On a phone the search and the categories each take the row: side
          // by side, both labels were cut (« Rechercher un », « Toutes les… »).
          groupClassName={cn("min-w-0 flex-1 max-sm:basis-full sm:w-64 sm:flex-none", LIST_CONTROL)}
          value={search}
          maxLength={100}
          onChange={(event) => setSearch(event.target.value)}
          onClear={() => setSearch("")}
          placeholder={t("searchProducts")}
          clearLabel={t("clearSearch")}
        />

        {/* With a manager the filter always shows: it is where the first category is created. */}
        {(categories.length > 0 || categoryIds.length > 0 || onManageCategories) && (
          <div className="w-full sm:contents">
            <CategoryFilterCombobox
              autoFocus={autoFocus}
              categories={categories}
              isLoading={isLoadingCategories}
              selectedCategoryIds={categoryIds}
              onChange={setCategoryIds}
              onManageCategories={onManageCategories}
              onCategoryAction={onCategoryAction}
            />
          </div>
        )}

        {isNarrowed && (
          <TimelineResetFiltersButton onReset={resetFilters} />
        )}
      </ListToolbar>
    </div>
  );
};

"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge, Button, Tabs, TabsList, TabsTab } from "@louez/ui";
import { cn } from "@louez/utils";
import { LIST_CONTROL, ListToolbar } from "@/components/dashboard/shared/list-toolbar";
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
  /** The toolbar's end group: how the list shows. */
  toolbarEnd?: ReactNode;
  /** A column sorts the list: the reset brings the catalogue order back too. */
  isSorted?: boolean;
  onResetSort?: () => void;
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
  toolbarEnd,
  isSorted = false,
  onResetSort,
}: ProductsFiltersViewProps) => {
  const t = useTranslations("dashboard.products");
  const tCommon = useTranslations("common");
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

  // Anything away from the default list (a filter, a search, a sort): one
  // way back to all the products in the catalogue order.
  const isNarrowed = status !== "all" || categoryIds.length > 0 || search !== "";
  const canReset = isNarrowed || (isSorted && onResetSort !== undefined);
  const reset = () => {
    if (isNarrowed) {
      setStatus("all");
      setCategoryIds([]);
      setSearch("");
    }
    onResetSort?.();
  };

  return (
    // Two rows, as on the reservations page: the status tabs, then the bar.
    // Once the filters' own width holds both (60rem), the bar moves to the
    // end of the tabs row and the table comes up. Wider controls than the
    // row has drop the bar under, as one.
    <div className="@container/products-filters">
      <div className="flex flex-wrap items-center justify-between gap-x-m gap-y-l sm:gap-y-xl">
        <div className="flex min-w-0 basis-full items-center gap-m @[60rem]/products-filters:basis-auto">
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
        <ListToolbar
          end={
            toolbarEnd || canReset ? (
              <>
                {toolbarEnd}
                {/* Last in the bar, a control like the others: appearing, it
                    moves nothing before it. */}
                {canReset && (
                  <Button
                    variant="outline"
                    className={cn(LIST_CONTROL, "ps-l pe-[calc(--spacing(4)-1px)] [&_svg]:mx-zero")}
                    onClick={reset}
                  >
                    <RotateCcw data-slot="icon" />
                    {tCommon("reset")}
                  </Button>
                )}
              </>
            ) : undefined
          }
          className="basis-full @[60rem]/products-filters:flex-none @[60rem]/products-filters:basis-auto"
        >
          <SearchInput
            disabled={searchDisabled}
            enableShortcut={!searchDisabled}
            // On a phone the search and the categories each take the row: side
            // by side, both labels were cut (« Rechercher un », « Toutes les… »).
            groupClassName={cn(
              "min-w-0 flex-1 max-sm:basis-full sm:w-64 sm:flex-none",
              LIST_CONTROL,
            )}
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
        </ListToolbar>
      </div>
    </div>
  );
};

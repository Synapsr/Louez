"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SortingState } from "@tanstack/react-table";
import { Rows3 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Toggle, toastManager } from "@louez/ui";
import { cn } from "@louez/utils";

import {
  CategoryManagerDrawer,
  type CategoryManagerAction,
} from "@/components/categories/category-manager-drawer";
import { FilteredEmptyState } from "@/components/dashboard/shared/filtered-empty-state";
import { LIST_CONTROL } from "@/components/dashboard/shared/list-toolbar";
import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { ProductsPageHeading } from "./products-page-heading";
import { useDebounce } from "@/hooks/use-debounce";
import { usePersistedToggle } from "@/hooks/use-persisted-toggle";
import { useWhatsNew } from "@/hooks/use-whats-new";
import { invalidateProductsList } from "@/lib/orpc/invalidation";
import { categoriesQueries } from "@/lib/queries/categories.queries";
import { productsQueries } from "@/lib/queries/products.queries";
import { ProductsTable } from "./products-table";
import { ProductsFilters, useProductsFilters } from "./products-filters";
import { useCollapsedSections } from "./hooks/use-collapsed-sections";
import { UpgradeModal, LimitBanner, BlurOverlay } from "@/components/dashboard/upgrade-modal";
import type { LimitStatus } from "@/lib/plan-limits";
import type { ProductStatusFilter, ProductsList } from "./types";
import type { CatalogPerformance } from "./utils/util.product-performance";

const EMPTY_COUNTS = { all: 0, active: 0, draft: 0, archived: 0 };

/** Where this browser keeps the « Group by category » choice. */
const GROUP_BY_CATEGORY_KEY = "louez:products:group-by-category";

interface ProductsPageContentProps {
  /** Where the folded sections are kept: each store has its own. */
  storeId: string;
  initialData: ProductsList;
  /** Filters the server rendered `initialData` with. */
  initialFilters: {
    status: ProductStatusFilter;
    categoryIds: string[];
    search: string;
  };
  limits: LimitStatus;
  currency?: string;
  /** The member may delete products. */
  canDelete: boolean;
  /** The catalogue's rentals over the last 30 days (left out when they could not be read). */
  performance?: CatalogPerformance;
}

export function ProductsPageContent({
  storeId,
  initialData,
  initialFilters,
  limits,
  currency,
  canDelete,
  performance,
}: ProductsPageContentProps) {
  const t = useTranslations("dashboard.products");
  const tCustomers = useTranslations("dashboard.customers");
  const queryClient = useQueryClient();
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  // The column sort, here so the toolbar's reset can bring the catalogue order back
  const [sorting, setSorting] = useState<SortingState>([]);
  // Set when the drawer opens for one category's ⋯ action, null for the list
  const [categoryAction, setCategoryAction] = useState<CategoryManagerAction | null>(null);
  const openCategoryManager = (action: CategoryManagerAction | null) => {
    setCategoryAction(action);
    setCategoryManagerOpen(true);
  };
  const { status, categoryIds, search, setStatus, setCategoryIds, setSearch } =
    useProductsFilters();
  // Fetch once typing pauses, but drop the search right away when it is cleared
  const debouncedSearch = useDebounce(search.trim(), 300);
  const querySearch = search.trim() ? debouncedSearch : "";
  const { dismissFeature } = useWhatsNew();

  // Filter changes are shallow, so the server props keep describing the
  // filters of the first render — only seed the cache while they still match.
  const matchesInitialFilters =
    status === initialFilters.status &&
    categoryIds.join(",") === initialFilters.categoryIds.join(",") &&
    querySearch === initialFilters.search;

  const productsQuery = useQuery({
    ...productsQueries.list({ status, categoryIds, search: querySearch }),
    initialData: matchesInitialFilters ? initialData : undefined,
    // Keep the previous list on screen while the new filter loads
    placeholderData: (previousData) => previousData,
  });
  const categoriesQuery = useQuery(categoriesQueries.list());

  const categories = categoriesQuery.data?.items ?? [];
  const categoryOrder = useMemo(() => categories.map((category) => category.id), [categories]);
  // Sections help once there is something to tell apart: on by default from
  // two categories, until the person chooses on this browser. Without any
  // category there is nothing to group, and no toggle.
  const [groupByCategoryChoice, setGroupByCategory] = usePersistedToggle(
    GROUP_BY_CATEGORY_KEY,
    categories.length >= 2,
  );
  const canGroup = categories.length > 0;
  const groupByCategory = canGroup && groupByCategoryChoice;
  const [collapsedSections, setCollapsedSections] = useCollapsedSections(storeId);

  const products = productsQuery.data?.items ?? [];
  const counts = productsQuery.data?.counts ?? EMPTY_COUNTS;
  // A status or a category narrows the list (the search has its own way back).
  const isFiltered = status !== "all" || categoryIds.length > 0;

  // Determine which products to show vs blur
  const displayLimit = limits.limit;
  const hasLimit = displayLimit !== null;
  const isOverLimit = limits.isOverLimit;
  const isAtLimit = limits.isAtLimit;

  // Split products into visible and blurred
  const visibleProducts = hasLimit && isOverLimit ? products.slice(0, displayLimit) : products;
  const blurredProducts = hasLimit && isOverLimit ? products.slice(displayLimit) : [];

  /**
   * Deleting a category reassigns (or unlinks) its products, so the list and
   * the filter selection both have to let go of it.
   */
  const handleCategoryDeleted = (categoryId: string) => {
    if (categoryIds.includes(categoryId)) {
      setCategoryIds(categoryIds.filter((id) => id !== categoryId));
    }
    void invalidateProductsList(queryClient);
  };

  // A grip held by a sort or the grouping: back to the catalogue order (no
  // sort, no sections), where the grips move the rows.
  const restoreCatalogueOrder = () => {
    setSorting([]);
    setGroupByCategory(false);
    toastManager.add({ title: t("grouping.orderRestored"), type: "info" });
  };

  const handleAddProductClick = (e: React.MouseEvent) => {
    if (isAtLimit) {
      e.preventDefault();
      setShowUpgradeModal(true);
      return;
    }

    // Opening the redesigned creation flow is the interaction the badge announces,
    // so only a click that actually reaches it may burn the badge.
    dismissFeature("product-creation-flow-redesign");
  };

  return (
    <div className="@container/products-page space-y-xl sm:space-y-xxl">
      {/* Header */}
      <ProductsPageHeading
        isAtLimit={isAtLimit}
        onUpgrade={() => setShowUpgradeModal(true)}
        onAddProduct={handleAddProductClick}
      />

      {/* Limit Banner */}
      {hasLimit && (
        <LimitBanner limitType="products" current={limits.current} limit={limits.limit!} />
      )}

      {/* The bar and the list it narrows, a step closer than the page's blocks */}
      <div className="space-y-l sm:space-y-xl">
        {/* Filters — reordering happens in the list itself (grip on each row) */}
        <ProductsFilters
          categories={categories}
          counts={counts}
          isLoadingCategories={categoriesQuery.isPending}
          onManageCategories={() => openCategoryManager(null)}
          onCategoryAction={(action, categoryId) => openCategoryManager({ action, categoryId })}
          // A sorted list hides the catalogue order (the one the grips move):
          // the bar's reset brings it back with the filters.
          isSorted={sorting.length > 0}
          onResetSort={() => setSorting([])}
          toolbarEnd={
            canGroup ? (
              <Toggle
                variant="outline"
                // The bar's inline padding, not the toggle's 7 px: the
                // icon 13 px in, as the search's; the label ending 16 px
                // from the edge, as the category filter's starts (the
                // toggle's 1 px border counts on both sides).
                className={cn(LIST_CONTROL, "ps-l pe-[calc(--spacing(4)-1px)] [&_svg]:mx-zero")}
                pressed={groupByCategory}
                onPressedChange={setGroupByCategory}
              >
                <Rows3 data-slot="icon" />
                {t("grouping.toggle")}
              </Toggle>
            ) : undefined
          }
        />

        {/* Products Table - Visible. A failed load says so before any empty
            state: neither "no match" nor the welcome page would be true. */}
        {productsQuery.isError ? (
          <QueryErrorState
            onRetry={() => void productsQuery.refetch()}
            isRetrying={productsQuery.isRefetching}
          />
        ) : (
          <div
            className={
              productsQuery.isPlaceholderData || productsQuery.isFetching
                ? "opacity-60 transition-opacity"
                : "transition-opacity"
            }
          >
            {products.length === 0 && (querySearch || isFiltered) ? (
              <FilteredEmptyState
                title={
                  querySearch
                    ? t("noSearchResultsDescription", { search: querySearch })
                    : t("noProducts")
                }
                onClearSearch={querySearch ? () => setSearch("") : undefined}
                clearSearchLabel={t("clearSearch")}
                onResetFilters={
                  isFiltered
                    ? () => {
                        setStatus("all");
                        setCategoryIds([]);
                      }
                    : undefined
                }
                resetFiltersLabel={tCustomers("filter.reset")}
              />
            ) : (
              <ProductsTable
                products={visibleProducts}
                currency={currency}
                canDelete={canDelete}
                isFiltered={isFiltered}
                reorderable
                performance={performance}
                sorting={sorting}
                onSortingChange={setSorting}
                groupByCategory={groupByCategory}
                categoryOrder={categoryOrder}
                selectedCategoryIds={categoryIds}
                collapsedSections={collapsedSections}
                onCollapsedSectionsChange={setCollapsedSections}
                onRestoreOrder={restoreCatalogueOrder}
                trailingReorderIds={blurredProducts.map((product) => product.id)}
              />
            )}
          </div>
        )}

        {/* Blurred Products Section */}
        {blurredProducts.length > 0 && (
          <div className="relative">
            {/* Blurred table */}
            <div className="blur-sm pointer-events-none select-none opacity-60">
              <ProductsTable
                products={blurredProducts}
                currency={currency}
                canDelete={canDelete}
                performance={performance}
                sorting={sorting}
                onSortingChange={setSorting}
                groupByCategory={groupByCategory}
                categoryOrder={categoryOrder}
                selectedCategoryIds={categoryIds}
                collapsedSections={collapsedSections}
                onCollapsedSectionsChange={setCollapsedSections}
              />
            </div>

            {/* Overlay */}
            <BlurOverlay limitType="products" />
          </div>
        )}
      </div>

      {/* Upgrade Modal */}
      <UpgradeModal
        open={showUpgradeModal}
        onOpenChange={setShowUpgradeModal}
        limitType="products"
        currentCount={limits.current}
        limit={limits.limit || 5}
      />

      {/* Category management — drawer only, there is no categories page */}
      <CategoryManagerDrawer
        open={categoryManagerOpen}
        onOpenChange={setCategoryManagerOpen}
        onCategoryDeleted={handleCategoryDeleted}
        startWith={categoryAction}
      />
    </div>
  );
}

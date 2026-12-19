"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { DragDropProvider } from "@dnd-kit/react";
import {
  createColumnHelper,
  useTable,
  type ExpandedState,
  type SortingState,
  type Updater,
} from "@tanstack/react-table";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ProductGlassIcon, ReservationsGlassIcon, WhatsNewGlassIcon } from "@louez/ui/icons/glass";

import { Button } from "@louez/ui";
import { Badge } from "@louez/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";
import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";

import { cn, formatCurrency } from "@louez/utils";

import {
  DataTableSortHead,
  groupableTableFeatures,
} from "@/components/dashboard/shared/data-table";
import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
import { FilteredEmptyState } from "@/components/dashboard/shared/filtered-empty-state";
import { DashboardPageEmptyState } from "@/components/dashboard/shared/dashboard-page-empty-state";
import { ProductImage } from "@/components/product/product-image";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { ProductActionDialogs } from "./[id]/components/product-action-dialogs";
import { useProductActions } from "./[id]/hooks/use-product-actions";
import {
  ProductDragHandle,
  type ProductReorderBlock,
  useProductSortable,
} from "./product-drag-handle";
import { useProductsReorder } from "./hooks/use-products-reorder";
import { ProductRentalsCell } from "./product-rentals-cell";
import { ProductRowMenu } from "./product-row-menu";
import { ProductsMobileList } from "./products-mobile-list";
import { SectionToggle, type FoldableSection } from "./product-section-toggle";
import type { Category, ProductListItem } from "./types";
import { formatListQuantity } from "./utils/util.product-list";
import {
  categoriesBesides,
  collapsedFromExpanded,
  expandedFromCollapsed,
  orderBySection,
  sectionOf,
} from "./utils/util.product-sections";
import { rentalsOf, type CatalogPerformance } from "./utils/util.product-performance";
import { PRODUCT_STATUS_BADGE_VARIANTS } from "./utils/util.product-status";

/** A status sorts in the order a product lives: on the storefront, being written, put away. */
const STATUS_ORDER = { active: 0, draft: 1, archived: 2 } as const;

const column = createColumnHelper<typeof groupableTableFeatures, ProductListItem>();

/**
 * The sortable columns. The cells stay hand-written below (the rows carry the
 * drag grip); TanStack only orders the rows, gathers them by section and
 * drives the heads.
 */
const buildColumns = (performance: CatalogPerformance | undefined, selectedCategoryIds: string[]) =>
  column.columns([
    // Never shown: the section a product falls in, what grouping gathers by
    column.accessor((product) => sectionOf(product, selectedCategoryIds)?.id ?? "", {
      id: "section",
      enableSorting: false,
    }),
    column.accessor((product) => product.name, { id: "name", sortFn: "words" }),
    column.accessor((product) => product.category?.name, {
      id: "category",
      sortFn: "words",
      sortUndefined: "last",
    }),
    column.accessor((product) => (performance ? rentalsOf(performance, product.id).rentals : 0), {
      id: "rentals",
      sortFn: "basic",
      sortDescFirst: true,
      enableSorting: Boolean(performance),
    }),
    column.accessor((product) => Number.parseFloat(product.price), {
      id: "price",
      sortFn: "basic",
    }),
    // What the column shows: the units in service, untracked stock last either way
    column.accessor(
      (product) =>
        product.stockKind === "untracked"
          ? undefined
          : (product.unitsInService ?? product.quantity),
      { id: "quantity", sortFn: "basic", sortUndefined: "last" },
    ),
    column.accessor((product) => STATUS_ORDER[product.status ?? "draft"], {
      id: "status",
      sortFn: "basic",
      sortDescFirst: false,
    }),
  ]);

interface ProductsTableProps {
  products: ProductListItem[];
  currency?: string;
  readOnly?: boolean;
  /** The member may delete products: otherwise the delete action is hidden. */
  canDelete?: boolean;
  /** A status or category filter narrows the list: when empty, it says so instead of welcoming. */
  isFiltered?: boolean;
  onOpenProduct?: (id: string) => void;
  getProductHref?: (id: string) => string;
  /** Rows carry a grip and a drop saves the new order at once (while no column sorts). */
  reorderable?: boolean;
  /** The rentals of the last 30 days: adds their column. */
  performance?: CatalogPerformance;
  /** The column sort, when the page keeps it (its header sorts too); else the table's own. */
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState) => void;
  /**
   * Sections by main category, in the store's category order (`categoryOrder`),
   * products without one last. Columns then sort within each section and the
   * grips wait, as under a sort.
   */
  groupByCategory?: boolean;
  /** The store's category ids, in its order: the order of the sections. */
  categoryOrder?: string[];
  /** The category filter: a product falls in the first of its categories it names. */
  selectedCategoryIds?: string[];
  /**
   * The sections folded to their title (their ids: a category id, '' for the
   * products without one), when the page keeps them; else the table's own.
   */
  collapsedSections?: string[];
  onCollapsedSectionsChange?: (collapsed: string[]) => void;
  /**
   * A sort or the grouping holds the grips: a click on one brings the
   * catalogue order back (no sort, no sections), ready to drag.
   */
  onRestoreOrder?: () => void;
  /**
   * Products listed after these rows, out of reach (behind the plan's
   * limit): a drop saves them too, after the moved rows, so the whole
   * listed catalogue order is sent as before.
   */
  trailingReorderIds?: string[];
}

const NO_CATEGORIES: string[] = [];

export const ProductsTable = ({
  products,
  currency = "EUR",
  readOnly = false,
  canDelete = true,
  isFiltered = false,
  onOpenProduct,
  getProductHref,
  reorderable = false,
  performance,
  sorting: controlledSorting,
  onSortingChange,
  groupByCategory = false,
  categoryOrder = NO_CATEGORIES,
  selectedCategoryIds = NO_CATEGORIES,
  collapsedSections: controlledCollapsed,
  onCollapsedSectionsChange,
  onRestoreOrder,
  trailingReorderIds,
}: ProductsTableProps) => {
  const t = useTranslations("dashboard.products");
  const tForm = useTranslations("dashboard.products.form");
  const tCommon = useTranslations("common");
  const { intl: formatLocale } = useFormatLocale();
  const tableRef = useRef<HTMLTableElement>(null);
  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false);
  const [showActionsFade, setShowActionsFade] = useState(false);
  const [ownSorting, setOwnSorting] = useState<SortingState>([]);
  const sorting = controlledSorting ?? ownSorting;
  const setSorting = (updater: Updater<SortingState>) => {
    const next = typeof updater === "function" ? updater(sorting) : updater;
    if (onSortingChange) onSortingChange(next);
    else setOwnSorting(next);
  };

  const actions = useProductActions({ readOnly, canDelete });
  const isSorted = sorting.length > 0;
  // The grip moves a product in the catalogue order: under a sort or in
  // sections (both hide that single order) it waits.
  const showsGrip = reorderable && !readOnly && products.length > 1;
  const canReorder = showsGrip && !isSorted && !groupByCategory;
  const reorderBlock: ProductReorderBlock | undefined =
    !showsGrip || canReorder ? undefined : isSorted ? "sorted" : "grouped";
  const reorder = useProductsReorder(products, trailingReorderIds);
  const reorderedProducts = reorder.products;
  // Sections keep the order the data first meets them in: the data comes
  // ordered by section, the catalogue order kept within each.
  const data = useMemo(() => {
    const list = showsGrip ? reorderedProducts : products;
    return groupByCategory ? orderBySection(list, categoryOrder, selectedCategoryIds) : list;
  }, [showsGrip, reorderedProducts, products, groupByCategory, categoryOrder, selectedCategoryIds]);
  const columns = useMemo(
    () => buildColumns(performance, selectedCategoryIds),
    [performance, selectedCategoryIds],
  );
  const grouping = useMemo(() => (groupByCategory ? ["section"] : []), [groupByCategory]);
  // Folding: TanStack's expanded state on the section rows, kept as the
  // folded section ids (a new category arrives open).
  const [ownCollapsed, setOwnCollapsed] = useState<string[]>([]);
  const collapsed = controlledCollapsed ?? ownCollapsed;
  const sectionIds = useMemo(
    () =>
      groupByCategory
        ? [...new Set(data.map((product) => sectionOf(product, selectedCategoryIds)?.id ?? ""))]
        : [],
    [groupByCategory, data, selectedCategoryIds],
  );
  const expanded = useMemo(
    () => expandedFromCollapsed(sectionIds, collapsed),
    [sectionIds, collapsed],
  );
  const setExpanded = (updater: Updater<ExpandedState>) => {
    const next = typeof updater === "function" ? updater(expanded) : updater;
    const nextCollapsed = collapsedFromExpanded(sectionIds, next, collapsed);
    if (onCollapsedSectionsChange) onCollapsedSectionsChange(nextCollapsed);
    else setOwnCollapsed(nextCollapsed);
  };

  const table = useTable({
    features: groupableTableFeatures,
    columns,
    data,
    getRowId: (product) => product.id,
    state: { sorting, grouping, expanded },
    onSortingChange: setSorting,
    onExpandedChange: setExpanded,
    // The folds are the person's: new data (a filter, a save) keeps them.
    autoResetExpanded: false,
  });
  const topRows = table.getRowModel().rows;
  // One untitled section when the list is not grouped.
  const sections: FoldableSection[] = groupByCategory
    ? topRows.map((group) => {
        const products = group.subRows.map((row) => row.original);
        return {
          id: String(group.groupingValue ?? ""),
          category: sectionOf(products[0], selectedCategoryIds),
          products,
          isExpanded: group.getIsExpanded(),
          // Alt-click folds or opens them all, as in a Finder list.
          toggle: (all: boolean) =>
            all ? table.toggleAllRowsExpanded(!group.getIsExpanded()) : group.toggleExpanded(),
        };
      })
    : [
        {
          id: "all",
          category: undefined,
          products: topRows.map((row) => row.original),
          isExpanded: true,
        },
      ];
  const sortColumn = (id: string) => table.getColumn(id)!;

  const formatPrice = (price: string) =>
    formatCurrency(Number.parseFloat(price), currency, formatLocale);
  const getLinkProps = (product: ProductListItem) => ({
    href: getProductHref?.(product.id) ?? `/dashboard/products/${product.id}`,
    prefetch: readOnly || onOpenProduct ? false : undefined,
    onClick: (event: MouseEvent) => {
      if (onOpenProduct || readOnly) event.preventDefault();
      onOpenProduct?.(product.id);
    },
  });

  useEffect(() => {
    const table = tableRef.current;
    const scrollContainer = table?.parentElement;

    if (!table || !scrollContainer) return;

    const updateActionsFade = () => {
      const maxScrollLeft = scrollContainer.scrollWidth - scrollContainer.clientWidth;
      const isOverflowing = maxScrollLeft > 1;

      setHasHorizontalOverflow(isOverflowing);
      setShowActionsFade(isOverflowing && scrollContainer.scrollLeft < maxScrollLeft - 1);
    };

    updateActionsFade();

    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateActionsFade);
    resizeObserver?.observe(table);
    resizeObserver?.observe(scrollContainer);
    scrollContainer.addEventListener("scroll", updateActionsFade, { passive: true });

    return () => {
      resizeObserver?.disconnect();
      scrollContainer.removeEventListener("scroll", updateActionsFade);
    };
  }, [products]);

  const actionsFadeClassName = cn(
    showActionsFade &&
      "before:pointer-events-none before:absolute before:inset-y-0 before:-left-6 before:w-6 before:bg-linear-to-r before:from-transparent before:via-background/70 before:to-background before:backdrop-blur-[1px] before:content-['']",
  );

  // The products page puts its way back (clear, reset) in its own state
  // before the table; other callers keep the plain title.
  if (products.length === 0 && isFiltered) {
    return <FilteredEmptyState title={t("noProducts")} />;
  }

  if (products.length === 0) {
    return (
      <DashboardPageEmptyState
        illustration={{
          main: ProductGlassIcon,
          companions: [ReservationsGlassIcon, WhatsNewGlassIcon],
        }}
        title={t("emptyState.title")}
        description={t("emptyState.description")}
        actions={
          <Button
            size="lg"
            disabled={readOnly}
            render={readOnly ? undefined : <Link href="/dashboard/products/new" />}
          >
            {t("addProduct")}
          </Button>
        }
      />
    );
  }

  // The rentals give way when the list narrows; the name and the category
  // wrap rather than pushing the table sideways.
  const rentalsCellClassName = "hidden @[56rem]/products:table-cell";
  // The columns after the category keep one width each, held to the end:
  // folding the category column into sections (or a filter changing which
  // badges show) gives its room to the name alone, never shifts them.
  const fixedWidth = {
    rentals: "w-36",
    price: "w-24",
    quantity: "w-24",
    status: "w-32",
  } as const;
  // A section's title spans the row (the hidden rentals column counts too).
  // Grouped, the section title names the category: the column gives way and
  // the row keeps the other categories as a chip after the name.
  const showsCategoryColumn = !groupByCategory;
  const columnCount = (showsGrip ? 1 : 0) + (performance ? 8 : 7) - (showsCategoryColumn ? 0 : 1);
  // Each row's place in the whole list (what the grips' sortable index reads)
  const sectionStarts = sections.map((_, index) =>
    sections.slice(0, index).reduce((total, section) => total + section.products.length, 0),
  );

  return (
    <>
      {/* The columns need ~840px. The layout follows the room the list gets
          (sidebar open or folded), not the window, like the customers list:
          narrower (a tablet, 1024 with the sidebar open), the cards take
          over, with the same price, stock and status. */}
      <div className="@container/products">
        <div className={cn(LIST_TABLE_FRAME, "hidden @[53rem]/products:block")}>
          <Table ref={tableRef}>
            <TableHeader>
              <TableRow>
                {showsGrip && (
                  <TableHead className="w-0 pe-zero">
                    <span className="sr-only">{t("reorder")}</span>
                  </TableHead>
                )}
                {/* The photo needs no title (and does not sort): screen readers keep one. */}
                <TableHead className="w-[80px]">
                  <span className="sr-only">{t("images")}</span>
                </TableHead>
                <DataTableSortHead column={sortColumn("name")}>{t("name")}</DataTableSortHead>
                {showsCategoryColumn && (
                  <DataTableSortHead column={sortColumn("category")}>
                    {t("category")}
                  </DataTableSortHead>
                )}
                {performance && (
                  <DataTableSortHead
                    column={sortColumn("rentals")}
                    className={cn(rentalsCellClassName, fixedWidth.rentals)}
                  >
                    {t("performance.column")}
                  </DataTableSortHead>
                )}
                <DataTableSortHead
                  column={sortColumn("price")}
                  align="end"
                  className={fixedWidth.price}
                >
                  {t("price")}
                </DataTableSortHead>
                <DataTableSortHead
                  column={sortColumn("quantity")}
                  align="center"
                  className={fixedWidth.quantity}
                >
                  {t("quantity")}
                </DataTableSortHead>
                <DataTableSortHead column={sortColumn("status")} className={fixedWidth.status}>
                  {tCommon("status")}
                </DataTableSortHead>
                <TableHead
                  className={cn(
                    "sticky right-0 z-20 w-[70px] bg-[color-mix(in_oklab,var(--color-muted)_50%,var(--color-card))]",
                    hasHorizontalOverflow && "edge-l-s",
                    actionsFadeClassName,
                  )}
                >
                  <span className="sr-only">{tCommon("actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <DragDropProvider onDragEnd={reorder.finishMove}>
              {sections.map((section, sectionIndex) => (
                <TableBody
                  key={section.id}
                  // A hairline over each section after the first: the last row
                  // of a body draws none.
                  className={cn(sectionIndex > 0 && "[&>tr:first-child]:edge-t-s")}
                >
                  {section.category !== undefined && (
                    // The whole row folds the section: one button across it
                    // (Enter and Space for free), the chevron says which way.
                    <TableRow className="bg-muted/30 hover:bg-muted/60">
                      <th
                        scope="rowgroup"
                        colSpan={columnCount}
                        className="p-zero text-start align-middle"
                      >
                        <SectionToggle section={section} className="h-9 px-l text-body-s" />
                      </th>
                    </TableRow>
                  )}
                  {section.isExpanded &&
                    section.products.map((product, productIndex) => (
                      <ProductTableRow
                        key={product.id}
                        product={product}
                        index={sectionStarts[sectionIndex] + productIndex}
                        showsGrip={showsGrip}
                        canReorder={canReorder}
                        reorderBlock={reorderBlock}
                        onRestoreOrder={onRestoreOrder}
                      >
                        <>
                          <TableCell>
                            <ProductImage
                              src={product.images?.[0]}
                              alt={product.name}
                              sizes="64px"
                              containerClassName="h-11 shrink-0"
                            />
                          </TableCell>
                          <TableCell className="min-w-40 whitespace-normal">
                            <div className="flex items-center">
                              <Link
                                {...getLinkProps(product)}
                                data-product-open={product.id}
                                className="line-clamp-2 min-w-0 font-medium hover:underline"
                              >
                                {product.name}
                              </Link>
                              {!showsCategoryColumn && (
                                <OtherCategoriesChip
                                  others={categoriesBesides(product, section.category ?? null)}
                                />
                              )}
                            </div>
                          </TableCell>
                          {showsCategoryColumn && (
                            <TableCell className="text-muted-foreground min-w-24 whitespace-normal">
                              {product.category?.name || "-"}
                              <OtherCategoriesChip others={product.otherCategories ?? []} />
                            </TableCell>
                          )}
                          {performance && (
                            <TableCell className={rentalsCellClassName}>
                              <ProductRentalsCell
                                rentals={rentalsOf(performance, product.id)}
                                performance={performance}
                              />
                            </TableCell>
                          )}
                          <TableCell className="text-right font-medium">
                            {formatPrice(product.price)}
                          </TableCell>
                          <TableCell className="text-center">
                            {product.stockKind === "untracked"
                              ? tForm("stockKindUntracked")
                              : formatListQuantity(product)}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={PRODUCT_STATUS_BADGE_VARIANTS[product.status || "draft"]}
                            >
                              {t(`status.${product.status || "draft"}`)}
                            </Badge>
                          </TableCell>
                          <TableCell
                            className={cn(
                              "sticky right-0 z-10 bg-card group-hover/row:bg-[color-mix(in_oklab,var(--color-muted)_40%,var(--color-card))]",
                              hasHorizontalOverflow && "edge-l-s",
                              actionsFadeClassName,
                            )}
                          >
                            <ProductRowMenu
                              product={product}
                              actions={actions}
                              canDelete={canDelete}
                            />
                          </TableCell>
                        </>
                      </ProductTableRow>
                    ))}
                </TableBody>
              ))}
            </DragDropProvider>
          </Table>
        </div>

        <div className="@[53rem]/products:hidden">
          <DragDropProvider onDragEnd={reorder.finishMove}>
            <ProductsMobileList
              sections={sections}
              showsGrip={showsGrip}
              canReorder={canReorder}
              reorderBlock={reorderBlock}
              onRestoreOrder={onRestoreOrder}
              actions={actions}
              canDelete={canDelete}
              formatPrice={formatPrice}
              getLinkProps={getLinkProps}
            />
          </DragDropProvider>
        </div>
      </div>

      <ProductActionDialogs actions={actions} />
    </>
  );
};

/**
 * A table row; with reordering on, its first cell is the grip that moves it.
 * Under a column sort the grip stays, faint, and says how to get it back.
 */
const ProductTableRow = ({
  product,
  index,
  showsGrip,
  canReorder,
  reorderBlock,
  onRestoreOrder,
  children,
}: {
  product: ProductListItem;
  index: number;
  showsGrip: boolean;
  canReorder: boolean;
  reorderBlock?: ProductReorderBlock;
  onRestoreOrder?: () => void;
  children: React.ReactNode;
}) => {
  const { ref, handleRef, isDragging } = useProductSortable(product.id, index, !canReorder);

  return (
    <TableRow
      ref={canReorder ? ref : undefined}
      className={cn("group/row", isDragging && "relative z-30 bg-background shadow-raised")}
    >
      {showsGrip && (
        <TableCell className="w-0 pe-zero">
          <ProductDragHandle
            handleRef={handleRef}
            blocked={reorderBlock}
            onBlockedClick={onRestoreOrder}
          />
        </TableCell>
      )}
      {children}
    </TableRow>
  );
};

/**
 * « +N » after the main category (or, grouped, after the name): the product's
 * other categories, named in
 * the tooltip (and to screen readers).
 */
const OtherCategoriesChip = ({ others }: { others: readonly Category[] }) => {
  const t = useTranslations("dashboard.products.grouping");
  if (others.length === 0) return null;
  const label = t("otherCategories", { names: others.map((category) => category.name).join(", ") });

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            className="bg-muted text-muted-foreground ms-s inline-flex shrink-0 h-5 items-center px-s align-middle text-body-s tabular-nums corner-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
        aria-label={label}
      >
        +{others.length}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
};

import type { Category, ProductListItem } from "../types";

/**
 * A section of the products list. `category` is the section's category,
 * `null` for the products without one, `undefined` for the one untitled
 * section of a list that is not grouped.
 */
export interface ProductSection {
  id: string;
  category: Category | null | undefined;
  products: ProductListItem[];
}

/**
 * The category a product's section is: its main one. Under a category filter,
 * the first of its categories the filter names, so filtering to one category
 * gives one section.
 */
export const sectionOf = (
  product: Pick<ProductListItem, "category" | "otherCategories">,
  selectedCategoryIds: readonly string[] = [],
): Category | null => {
  const categories = [
    ...(product.category ? [product.category] : []),
    ...(product.otherCategories ?? []),
  ];
  if (selectedCategoryIds.length > 0) {
    const selected = categories.find((category) => selectedCategoryIds.includes(category.id));
    if (selected) return selected;
  }
  return categories[0] ?? null;
};

/**
 * The list ordered by section: the store's category order, a category it does
 * not know after those, the products without a category last. Stable, so each
 * section keeps the catalogue order.
 */
export const orderBySection = <T extends Pick<ProductListItem, "category" | "otherCategories">>(
  products: readonly T[],
  categoryOrder: readonly string[],
  selectedCategoryIds: readonly string[] = [],
): T[] => {
  const rankOf = new Map(categoryOrder.map((id, index) => [id, index]));
  const rank = (product: T) => {
    const category = sectionOf(product, selectedCategoryIds);
    if (!category) return categoryOrder.length + 1;
    return rankOf.get(category.id) ?? categoryOrder.length;
  };
  return products
    .map((product, index) => ({ product, index, rank: rank(product) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ product }) => product);
};

/**
 * A product's categories besides its section's: what a grouped row names
 * beside the product, since the section title already gives that one.
 */
export const categoriesBesides = (
  product: Pick<ProductListItem, "category" | "otherCategories">,
  section: Pick<Category, "id"> | null,
): Category[] =>
  [...(product.category ? [product.category] : []), ...(product.otherCategories ?? [])].filter(
    (category) => category.id !== section?.id,
  );

/**
 * The row id TanStack gives a section's group row: the grouping column's id,
 * then the section's value (`section` gathers by category id, '' without one).
 */
export const sectionRowId = (sectionId: string) => `section:${sectionId}`;

/**
 * TanStack's expanded state from the folded sections: a section is open
 * unless the person folded it, so a new category arrives open.
 */
export const expandedFromCollapsed = (
  sectionIds: readonly string[],
  collapsed: readonly string[],
): Record<string, boolean> =>
  Object.fromEntries(sectionIds.map((id) => [sectionRowId(id), !collapsed.includes(id)]));

/**
 * The folded sections from TanStack's expanded state (`true` opens them all).
 * A folded section the list does not show now (filtered out) stays folded.
 */
export const collapsedFromExpanded = (
  sectionIds: readonly string[],
  expanded: true | Record<string, boolean>,
  previous: readonly string[],
): string[] => {
  if (expanded === true) return previous.filter((id) => !sectionIds.includes(id));
  const shown = sectionIds.filter((id) => !expanded[sectionRowId(id)]);
  return [...previous.filter((id) => !sectionIds.includes(id)), ...shown];
};

/** The folded sections as kept in storage: anything but a list of ids reads as none. */
export const parseCollapsedSections = (value: string | null): string[] => {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

export const RELATED_PRODUCTS_LIMIT = 12;
export const MIN_RELATED_PRODUCTS = 4;

interface MergeRelatedProductsInput<T extends { id: string }> {
  sameCategory: readonly T[];
  fallback: readonly T[];
  /** Products that must never appear (current product, accessories already shown inline). */
  excludeIds?: ReadonlySet<string>;
  /** Products pushed behind primary items (e.g. store accessories) unless still needed. */
  deprioritizedIds?: ReadonlySet<string>;
  limit?: number;
}

/**
 * Builds the related-products rail: same-category peers come first, then
 * primary products from the rest of the catalog when the category is sparse,
 * keeping current and inline-accessory items out.
 */
export const mergeRelatedProducts = <T extends { id: string }>({
  sameCategory,
  fallback,
  excludeIds = new Set(),
  deprioritizedIds = new Set(),
  limit = RELATED_PRODUCTS_LIMIT,
}: MergeRelatedProductsInput<T>): T[] => {
  const result: T[] = [];
  const seen = new Set<string>(excludeIds);

  const pushUnique = (items: readonly T[]) => {
    for (const item of items) {
      if (result.length >= limit) return;
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      result.push(item);
    }
  };

  pushUnique(sameCategory);
  if (result.length >= MIN_RELATED_PRODUCTS) {
    return result;
  }

  const primaryFallback: T[] = [];
  const secondaryFallback: T[] = [];
  for (const item of fallback) {
    if (seen.has(item.id)) continue;
    if (deprioritizedIds.has(item.id)) {
      secondaryFallback.push(item);
    } else {
      primaryFallback.push(item);
    }
  }

  pushUnique(primaryFallback);
  if (result.length < MIN_RELATED_PRODUCTS) {
    pushUnique(secondaryFallback);
  }

  return result;
};

export const PRODUCT_DETAIL_TABS = [
  "reservations",
  "product",
  "pricing",
  "stock",
  "accessories",
] as const;

export type ProductDetailTab = (typeof PRODUCT_DETAIL_TABS)[number];

export const DEFAULT_PRODUCT_DETAIL_TAB: ProductDetailTab = "reservations";

export const isProductDetailTab = (value: unknown): value is ProductDetailTab =>
  typeof value === "string" && (PRODUCT_DETAIL_TABS as readonly string[]).includes(value);

/**
 * The tab a product was last left on, on this browser. One key per store and
 * product: a product reopens on its own tab, not on the last one seen
 * anywhere.
 */
export const productTabStorageKey = (storeId: string, productId: string) =>
  `louez:product-tab:${storeId}:${productId}`;

/**
 * The tab to show: the link's `?tab=` first (a link naming a tab means it),
 * then the one remembered for this product, then Réservations.
 */
export const resolveProductDetailTab = (
  fromUrl: ProductDetailTab | null,
  remembered: string | null,
): ProductDetailTab =>
  fromUrl ?? (isProductDetailTab(remembered) ? remembered : DEFAULT_PRODUCT_DETAIL_TAB);

/**
 * Older links name a tab by fragment: the old edit page's `#section-*`
 * anchors open the matching card, `#section-stock` the stock editor itself
 * (in its dialog over the inventory, for a product tracking units); `#stock`
 * is the inventory, and the old `#history` lands there too: the units'
 * activity follows it. Any other fragment names no tab.
 */
export const tabFromHash = (
  hash: string,
): { tab: ProductDetailTab; editingStock: boolean } | null => {
  switch (hash) {
    case "#reservations":
      return { tab: "reservations", editingStock: false };
    case "#section-product":
      return { tab: "product", editingStock: false };
    case "#section-pricing":
      return { tab: "pricing", editingStock: false };
    case "#section-stock":
      return { tab: "stock", editingStock: true };
    case "#stock":
    case "#history":
      return { tab: "stock", editingStock: false };
    case "#section-accessories":
      return { tab: "accessories", editingStock: false };
    default:
      return null;
  }
};

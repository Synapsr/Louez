import type { ProductFormSectionKey } from "../types";

/**
 * Where a form field lives on the product page: the tab holding it, or
 * `delivery`, the delivery mode under the Stock tab (beside the inventory,
 * outside the stock dialog). `null`: no tab holds it (the status is the
 * header's).
 */
export type ProductFormFieldPlace = ProductFormSectionKey | "delivery";

const FIELD_PLACES: Record<string, ProductFormFieldPlace> = {
  name: "product",
  description: "product",
  aiContext: "product",
  categoryIds: "product",
  images: "product",
  imageHistory: "product",
  videoUrl: "product",
  price: "pricing",
  basePriceDuration: "pricing",
  pricingKind: "pricing",
  pricingMode: "pricing",
  pricingTiers: "pricing",
  rateTiers: "pricing",
  enforceStrictTiers: "pricing",
  deposit: "pricing",
  taxSettings: "pricing",
  promotion: "pricing",
  quantity: "stock",
  stockKind: "stock",
  trackUnits: "stock",
  units: "stock",
  bookingAttributeAxes: "stock",
  deliveryMode: "delivery",
  accessories: "accessories",
};

/** The place of a validation issue's root field (its path's first key). */
export const productFormFieldPlace = (rootField: string): ProductFormFieldPlace | null =>
  FIELD_PLACES[rootField] ?? null;

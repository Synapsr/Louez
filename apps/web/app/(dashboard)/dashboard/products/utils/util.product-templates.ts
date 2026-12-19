import type { PricingKind } from "@louez/types";

import type { StockOption } from "./util.product-kind-choices";

/**
 * The templates a new product can start from (« Modèles »): what the rental
 * company rents, in its own words, each setting the pricing kind and the
 * stock option that suit it. `blank` changes nothing.
 */
export const PRODUCT_TEMPLATES = [
  { id: "identical_items", pricingKind: "duration", stock: "quantity" },
  { id: "numbered_items", pricingKind: "duration", stock: "units" },
  { id: "flat_rate", pricingKind: "fixed", stock: "quantity" },
  { id: "service", pricingKind: "fixed", stock: "untracked" },
  { id: "consumable", pricingKind: "fixed", stock: "consumable" },
] as const satisfies ReadonlyArray<{ id: string; pricingKind: PricingKind; stock: StockOption }>;

export type ProductTemplate = (typeof PRODUCT_TEMPLATES)[number];

export type ProductTemplateId = ProductTemplate["id"] | "blank";

/** The template the form's settings match, if any. */
export const matchProductTemplate = (
  pricingKind: PricingKind | undefined,
  stock: StockOption,
): ProductTemplate | null =>
  PRODUCT_TEMPLATES.find(
    (template) => template.pricingKind === (pricingKind ?? "duration") && template.stock === stock,
  ) ?? null;

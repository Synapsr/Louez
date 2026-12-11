import type { AccessoryLink } from "@/lib/storefront/storefront.types";
import { selectOptionalAccessories } from "@/lib/utils/cart-required-accessories";

/**
 * Optional accessories that can be offered on the product page: in stock
 * (`quantity === null || quantity > 0`) and not already sitting in the cart.
 */
export const selectComplementaryAccessories = (
  accessories: AccessoryLink[],
  cartProductIds: ReadonlySet<string>,
): AccessoryLink[] =>
  selectOptionalAccessories(accessories).filter(
    (accessory) =>
      (accessory.quantity === null || accessory.quantity > 0) && !cartProductIds.has(accessory.id),
  );

/** Immutably toggles an accessory id inside a selection set. */
export const toggleExtraId = (
  current: ReadonlySet<string>,
  id: string,
): ReadonlySet<string> => {
  const next = new Set(current);
  if (!next.delete(id)) {
    next.add(id);
  }
  return next;
};

/** Keeps only selected accessory ids that are still offerable right now. */
export const resolveActiveExtraIds = (
  selectedIds: ReadonlySet<string>,
  offerableAccessories: readonly AccessoryLink[],
): ReadonlySet<string> => {
  if (selectedIds.size === 0 || offerableAccessories.length === 0) {
    return new Set();
  }
  const offerableIds = new Set(offerableAccessories.map((accessory) => accessory.id));
  const active = new Set<string>();
  for (const id of selectedIds) {
    if (offerableIds.has(id)) {
      active.add(id);
    }
  }
  return active;
};

/**
 * Safety-net upsell rule: when the visitor clicks "Add to cart" without having
 * pre-selected any complementary accessory on the page, still show the quick-add
 * extras modal if at least one optional accessory is offerable.
 */
export const shouldOfferExtrasModal = (
  activeExtraIds: ReadonlySet<string>,
  offerableAccessories: readonly AccessoryLink[],
): boolean => activeExtraIds.size === 0 && offerableAccessories.length > 0;

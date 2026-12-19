import type { ProductListItem } from "../types";

/**
 * The stock the list shows for a counted product: "11/12" (in service / in
 * the fleet) while downtimes hold some of a tracked product's units, else the
 * count alone. The product page's Stock tile counts the same way.
 */
export const formatListQuantity = ({
  quantity,
  unitsInService,
}: Pick<ProductListItem, "quantity" | "unitsInService">) =>
  unitsInService != null && unitsInService < quantity
    ? `${unitsInService}/${quantity}`
    : String(quantity);

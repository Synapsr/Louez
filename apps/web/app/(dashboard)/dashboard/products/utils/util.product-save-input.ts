import type { ProductDeliveryMode } from "@louez/types";

/**
 * The product the form saves. Its delivery mode is sent only where the form
 * shows it, in a store that lets products set their own: left out, an update
 * keeps the mode the server holds then, read under the product's lock, and a
 * new product follows the store.
 */
export const toProductSaveInput = <Value extends { deliveryMode?: ProductDeliveryMode }>(
  value: Value,
  showsDeliveryMode: boolean,
): Omit<Value, "deliveryMode"> & Partial<Pick<Value, "deliveryMode">> => {
  if (showsDeliveryMode) return value;
  const { deliveryMode: _hidden, ...saved } = value;
  return saved;
};

/**
 * Whether the reservation has a line an inspection covers: one of a product
 * of the catalog, as the inspection's page lists them and the server counts
 * them. A reservation of typed-in lines only has nothing to inspect, and a
 * store that requires inspections lets it go without one.
 */
export const hasInspectableLines = (items: ReadonlyArray<{ product: unknown }>): boolean =>
  items.some((item) => item.product !== null && item.product !== undefined);

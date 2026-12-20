/**
 * The catalogue's rentals over the last 30 days, as the products list shows
 * them: a figure per row. It reads the ranking of the sales page
 * (`productPerformance`): a rental is a reservation of the product that
 * brought a payment over the window, so the list and Analytics never disagree.
 */

export const PRODUCT_PERFORMANCE_PERIOD = "30d" as const;

export interface ProductRentals {
  /** Reservations of the product that brought a payment over the window. */
  rentals: number;
  /** Its share of the payments received over the window. */
  revenue: string;
  /** 1 for the most rented; null for a product nobody rented. */
  rank: number | null;
}

export interface CatalogPerformance {
  currency: string;
  byId: Record<string, ProductRentals>;
  /** Products rented at least once (the ranks run from 1 to this). */
  rankedCount: number;
  /** The most rented product's figure: the rows' bars are measured against it. */
  maxRentals: number;
}

interface RankedInput {
  id: string;
  name: string;
  revenue: string;
  reservations: number;
}

/** Ranks the products by rentals, the revenue breaking ties. */
export function buildCatalogPerformance({
  ranking,
  currency,
}: {
  ranking: RankedInput[];
  currency: string;
}): CatalogPerformance {
  const rented = ranking
    .filter((product) => product.reservations > 0)
    .sort(
      (a, b) =>
        b.reservations - a.reservations ||
        Number(b.revenue) - Number(a.revenue) ||
        a.name.localeCompare(b.name),
    );

  const byId: Record<string, ProductRentals> = {};
  rented.forEach((product, index) => {
    byId[product.id] = { rentals: product.reservations, revenue: product.revenue, rank: index + 1 };
  });

  return {
    currency,
    byId,
    rankedCount: rented.length,
    maxRentals: rented[0]?.reservations ?? 0,
  };
}

/** A product's rentals, zero when nobody rented it. */
export const rentalsOf = (performance: CatalogPerformance, id: string): ProductRentals =>
  performance.byId[id] ?? { rentals: 0, revenue: "0.00", rank: null };

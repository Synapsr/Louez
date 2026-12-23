import type { PricingCatalog } from "./catalogue-line-pricing";
import { priceCart, type PricedCart, type PricedCartLine } from "./price-cart";

/**
 * What more time costs on a booked rental, as an extension and a late fee
 * both charge it: the price from the pickup to the new end, less the price
 * from the pickup to the booked end. Seasons, duration tiers, rounding and an
 * unbilled pickup day are the booking's own, so a day added at the end costs
 * what the same day booked at once would have.
 *
 * Pure: the caller loads the catalogue and compares the prices it gives with
 * the ones the reservation stored.
 */

const cents = (value: number) => Math.round(value * 100);

export interface AddedTimeRental {
  startDate: Date;
  /** The booked end. */
  endDate: Date;
  pickupDayUnbilled: boolean;
}

export interface AddedTimeLine {
  productId: string;
  /** What the line rents. */
  quantity: number;
  /** How many of them take the added time; the rest keep their booked price. */
  extended: number;
}

export interface AddedTimePrice {
  /** The lines at their booked quantity, to the booked end. */
  original: PricedCart;
  /** The same lines, the added time charged on what takes it. */
  lines: PricedCartLine[];
}

/**
 * Prices `lines` to the booked end, then with the time to `end` added on what
 * takes it. Null when a product is not in the catalogue. A line's added price
 * can be negative when a longer duration reaches a cheaper tier: the caller
 * decides what that means.
 */
export function priceAddedTime({
  catalog,
  rental,
  lines,
  end,
}: {
  catalog: PricingCatalog;
  rental: AddedTimeRental;
  lines: readonly AddedTimeLine[];
  end: Date;
}): AddedTimePrice | null {
  // Priced as booked, in the time zone the catalogue was loaded with, the pickup
  // day billed or not as the reservation froze it: the new return moves the
  // billed end to the midnight after it, so the supplement is the days added and
  // nothing else.
  const price = (date: Date, quantityOf: (line: AddedTimeLine) => number) =>
    priceCart({
      catalog,
      lines: lines.map((line) => ({
        productId: line.productId,
        quantity: quantityOf(line),
        startDate: rental.startDate.toISOString(),
        endDate: date.toISOString(),
        pickupDayUnbilled: rental.pickupDayUnbilled,
      })),
    });
  const original = price(rental.endDate, (line) => line.quantity);
  // A line that takes none of the time keeps its price as it is (priced with
  // one unit, the result unused).
  const extendedAt = (date: Date) => price(date, (line) => Math.max(1, line.extended));
  const before = extendedAt(rental.endDate);
  const after = extendedAt(end);
  if (!original.ok || !before.ok || !after.ok) return null;
  return {
    original: original.cart,
    lines: original.cart.lines.map((line, index) => {
      const extended = lines[index]?.extended ?? 0;
      const lineBefore = before.cart.lines[index];
      const lineAfter = after.cart.lines[index];
      if (!lineBefore || !lineAfter || extended === line.quantity) return lineAfter ?? line;
      if (extended === 0) return line;
      // The booked price of the whole line, plus what the added time costs the part that takes it.
      const added = (pick: (priced: PricedCartLine) => number) =>
        (cents(pick(line)) + cents(pick(lineAfter)) - cents(pick(lineBefore))) / 100;
      const subtotal = added((priced) => priced.subtotal);
      return {
        ...lineAfter,
        quantity: line.quantity,
        subtotal,
        unitPrice: subtotal / line.quantity,
        originalSubtotal: added((priced) => priced.originalSubtotal),
        savings: added((priced) => priced.savings),
        totalDeposit: line.totalDeposit,
        depositPerUnit: line.depositPerUnit,
      };
    }),
  };
}

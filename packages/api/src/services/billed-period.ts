import type { PricingBreakdown, PricingKind, PricingMode } from "@louez/types";
import {
  resolveReservationBilledWindow,
  storeTimezone,
  type BilledWindowProduct,
} from "@louez/utils";

interface BilledLine {
  product: {
    pricingKind: PricingKind;
    pricingMode: PricingMode | null;
    basePeriodMinutes: number | null;
  } | null;
  pricingBreakdown: Pick<PricingBreakdown, "pricingKind" | "pricingMode"> | null;
}

/** What a line is priced as: its product, or, once the product is gone or for a custom line, what its breakdown recorded. */
const pricedAs = (line: BilledLine): BilledWindowProduct | null =>
  line.product ??
  (line.pricingBreakdown
    ? {
        pricingKind: line.pricingBreakdown.pricingKind ?? "duration",
        pricingMode: line.pricingBreakdown.pricingMode,
        basePeriodMinutes: null,
      }
    : null);

/**
 * The period a reservation is billed for when it does not bill its pickup
 * day (`reservations.pickup_day_unbilled`): from 00:00 on the day after
 * pickup to 00:00 on the day after return, in the time zone its price was
 * counted in (`pricing_timezone`, the store's `timezone` when it recorded
 * none). Null when it bills its physical period: the flag is off, the rental
 * ends on its pickup day, or none of its lines is priced per day or longer.
 */
export const reservationBilledPeriod = (
  reservation: {
    startDate: Date;
    endDate: Date;
    pickupDayUnbilled: boolean;
    pricingTimezone: string | null;
    items: readonly BilledLine[];
  },
  timezone: string | null | undefined,
): { start: Date; end: Date; days: number; timezone: string } | null => {
  const pricingTimezone = storeTimezone(reservation.pricingTimezone ?? timezone);
  const window = resolveReservationBilledWindow({
    start: reservation.startDate,
    end: reservation.endDate,
    timezone: pricingTimezone,
    pickupDayUnbilled: reservation.pickupDayUnbilled,
    products: reservation.items.flatMap((line) => {
      const product = pricedAs(line);
      return product ? [product] : [];
    }),
  });
  return window
    ? { start: window.start, end: window.end, days: window.days, timezone: pricingTimezone }
    : null;
};

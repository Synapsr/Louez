import { reservations, type Transaction } from "@louez/db";
import {
  getCountryTimezones,
  getTimezoneForCountry,
  isSameTimezone,
  resolveCountryTimezone,
  storeOffsetAt,
  storeTimezone,
} from "@louez/utils";
import { and, count, eq, gt, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";

import { timezoneErrors, type listTimezonesOutput } from "../contracts/timezones";

/**
 * A store's time zone (`stores.settings.timezone`): one of its country's or of
 * the country's territories. Every date the store sees follows it; the price
 * of a reservation never does (`reservations.pricing_timezone`).
 */

/** The offset of `timezone` at `at`, `+02:00`, as ISO 8601 writes it. */
const utcOffsetOf = (timezone: string, at: Date): string => {
  const minutes = Math.round(storeOffsetAt(at, timezone) / 60_000);
  const digits = (value: number) => String(value).padStart(2, "0");
  const size = Math.abs(minutes);
  return `${minutes < 0 ? "-" : "+"}${digits(Math.floor(size / 60))}:${digits(size % 60)}`;
};

/** The time zones to choose from in a country, with their offset at `now`. */
export const listTimezones = (
  country: string,
  now = new Date(),
): z.infer<typeof listTimezonesOutput> => ({
  country,
  mainTimezone: getTimezoneForCountry(country),
  timezones: getCountryTimezones(country).map(({ timezone, territory }) => ({
    timezone,
    territory,
    utcOffset: utcOffsetOf(timezone, now),
  })),
});

/**
 * The zone a store of `country` runs on: the one asked, refused with
 * `TIMEZONE_NOT_IN_COUNTRY` when it is not the country's; else the one it has,
 * as long as the country has it too; else the country's main one.
 */
export const chooseStoreTimezone = ({
  country,
  asked,
  current,
}: {
  country: string;
  asked?: string | null;
  current?: string | null;
}): string => {
  if (asked) {
    const timezone = resolveCountryTimezone(country, asked);
    if (!timezone) throw timezoneErrors.notInCountry(asked, country);
    // The same zone under a former name is no change.
    return current && isSameTimezone(timezone, current) ? current : timezone;
  }
  return current && resolveCountryTimezone(country, current)
    ? current
    : getTimezoneForCountry(country);
};

/**
 * Before a store leaves its time zone, records it on the reservations that
 * never recorded theirs, so their price and billed period stay as they were
 * agreed. In the transaction that writes the new zone, under the store's lock.
 */
export const keepReservationPrices = async (
  tx: Transaction,
  storeId: string,
  previousTimezone: string | null | undefined,
): Promise<void> => {
  await tx
    .update(reservations)
    .set({ pricingTimezone: storeTimezone(previousTimezone) })
    .where(and(eq(reservations.storeId, storeId), isNull(reservations.pricingTimezone)));
};

/** The reservations not over yet: they keep their moment, and show in the store's new zone. */
export const countUpcomingReservations = async (
  executor: Pick<Transaction, "select">,
  storeId: string,
  now = new Date(),
): Promise<number> => {
  const [row] = await executor
    .select({ total: count() })
    .from(reservations)
    .where(
      and(
        eq(reservations.storeId, storeId),
        eq(reservations.isTest, false),
        inArray(reservations.status, ["pending", "confirmed", "ongoing"]),
        gt(reservations.endDate, now),
      ),
    );
  return row?.total ?? 0;
};

import { sql, type AnyColumn } from "drizzle-orm";

import { toStoreDate } from "@louez/utils";

/**
 * Numbers that start again each year, `YYYY-NNNN`, the year on the store's
 * clock. The next one follows the highest already given under that year: a
 * count, or a window of creation dates, gives a number twice once the store
 * changes its time zone around New Year.
 */
export const yearlyNumbers = (
  number: AnyColumn,
  timezone: string | null | undefined,
  now = new Date(),
) => {
  const [year] = toStoreDate(now, timezone).split("-");
  const prefix = `${year}-`;
  return {
    /** The rows that hold a number of that year. */
    given: sql`${number} REGEXP ${`^${prefix}[0-9]+$`}`,
    /** The highest sequence among them, null when there is none. */
    highest: sql<
      number | null
    >`MAX(CAST(SUBSTRING(${number}, ${prefix.length + 1}) AS UNSIGNED))`.mapWith(Number),
    /** The number after that sequence. */
    after: (highest: number | null | undefined) =>
      `${prefix}${String((highest ?? 0) + 1).padStart(4, "0")}`,
  };
};

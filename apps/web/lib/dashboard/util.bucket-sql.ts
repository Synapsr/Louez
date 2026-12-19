import { sql, type SQLWrapper } from "drizzle-orm";

/**
 * Which bucket a timestamp falls in, as an index into the buckets' starts
 * (oldest first): SQL that sorts the rows into days or weeks, so a single
 * grouped query counts the whole series. The last bucket stays open-ended,
 * like the figure it ends on; the query limits rows to the series' span.
 * Only called with two buckets or more: a single one needs no sorting.
 */
export const bucketIndexSql = (column: SQLWrapper, starts: Date[]) =>
  sql<number>`CASE ${sql.join(
    starts.slice(1).map((start, index) => sql`WHEN ${column} < ${start} THEN ${index}`),
    sql` `,
  )} ELSE ${starts.length - 1} END`;

type BucketRow = { index: number | string; amount: number | string };

/** Grouped rows, read in any order (MySQL sums come back as strings), one value per bucket. */
export const sumPerBucket = (buckets: number, rows: BucketRow[]): number[] => {
  const values = Array.from({ length: buckets }, () => 0);
  for (const row of rows) {
    const index = Number(row.index);
    if (index >= 0 && index < buckets) values[index] = (values[index] ?? 0) + Number(row.amount);
  }
  return values;
};

/** Grouped rows as a running total over the buckets. */
export const runningTotal = (buckets: number, rows: BucketRow[]): number[] => {
  let total = 0;
  return sumPerBucket(buckets, rows).map((amount) => (total += amount));
};

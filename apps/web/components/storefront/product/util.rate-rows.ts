const DAY_MINUTES = 1440;

export interface RateRowUnitPrice {
  /** Normalized price for one `unitPeriodMinutes` slice. */
  amount: number;
  /** Period length the unit price is expressed over (e.g. 60 for 1h, 1440 for 1 day). */
  unitPeriodMinutes: number;
}

/**
 * Computes the secondary unit price printed under a rate row, or `null` when
 * no breakdown helps the visitor.
 *
 * Daily and multi-day tiers (`>= 1440` min) are never divided by a sub-daily
 * base period (like 4 hours): showing `€3.33 / 4 hours` on a `1 day (€20)`
 * rate is misleading because a rental shop is not open 24h/24. Instead, rows
 * of 1 day or more normalize against at least 1 day (so `1 day` has no
 * breakdown, and `2 days` / `1 week` show `X € / day`).
 */
export const getRateRowUnitPrice = (
  rowPrice: number,
  rowPeriodMinutes: number,
  comparisonPeriodMinutes: number,
): RateRowUnitPrice | null => {
  if (rowPeriodMinutes <= 0 || comparisonPeriodMinutes <= 0) {
    return null;
  }

  const unitPeriodMinutes =
    rowPeriodMinutes >= DAY_MINUTES
      ? Math.max(comparisonPeriodMinutes, DAY_MINUTES)
      : comparisonPeriodMinutes;

  const duration = rowPeriodMinutes / unitPeriodMinutes;
  if (duration <= 1) {
    return null;
  }

  return {
    amount: rowPrice / duration,
    unitPeriodMinutes,
  };
};

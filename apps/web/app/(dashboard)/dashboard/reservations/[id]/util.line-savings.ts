/** A reservation line as stored, enough to read what it saved. */
export interface StoredLineForSavings {
  productId?: string | null;
  quantity: number;
  totalPrice: string | number;
  pricingBreakdown?: Record<string, unknown> | object | null;
}

/**
 * The price a line had before its savings, as recorded at pricing: the rate's
 * saving (discountAmount) over the price before a discount set on the line
 * (originalPrice, per unit). Null when nothing was saved. A custom item's
 * price is typed, never a discount.
 */
export const getLineOriginalTotal = (item: StoredLineForSavings): number | null => {
  const breakdown = item.pricingBreakdown as
    | { isManualOverride?: unknown; originalPrice?: unknown; discountAmount?: unknown }
    | null
    | undefined;
  const total = typeof item.totalPrice === "number" ? item.totalPrice : parseFloat(item.totalPrice);
  if (!breakdown || !item.productId || !Number.isFinite(total)) return null;
  const originalUnit = breakdown.isManualOverride ? Number(breakdown.originalPrice) : NaN;
  const calculated = Number.isFinite(originalUnit) ? originalUnit * item.quantity : total;
  const rateSaving = Number(breakdown.discountAmount);
  const original = calculated + (Number.isFinite(rateSaving) && rateSaving > 0 ? rateSaving : 0);
  return original - total >= 0.01 ? original : null;
};

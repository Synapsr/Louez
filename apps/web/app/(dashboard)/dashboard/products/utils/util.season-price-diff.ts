/**
 * How far a season's base price is from the product's, in whole percent:
 * `null` when either is missing or they are equal (nothing to say).
 */
export const seasonPriceDiff = (
  basePrice: string | undefined,
  seasonalPrice: string | undefined,
): { percent: number; isHigher: boolean } | null => {
  const base = Number.parseFloat((basePrice ?? "").replace(",", "."));
  const seasonal = Number.parseFloat((seasonalPrice ?? "").replace(",", "."));
  if (!base || !seasonal || base === seasonal) return null;
  const percent = Math.round(((seasonal - base) / base) * 100);
  if (percent === 0) return null;
  return { percent: Math.abs(percent), isHigher: seasonal > base };
};

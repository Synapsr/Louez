/**
 * `total`, a whole number of units, shared out by `weights` in whole units: the
 * units left by the rounding go to the largest remainders, the first of equal
 * ones, so the parts always add up to it. The first takes it all when no weight
 * counts.
 */
export function shareOut(total: number, weights: readonly number[]): number[] {
  const weight = weights.reduce((sum, value) => sum + value, 0);
  if (weight <= 0) return weights.map((_, index) => (index === 0 ? total : 0));
  const shares = weights.map((value, index) => {
    const exact = (total * value) / weight;
    return { index, units: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  const left = total - shares.reduce((sum, share) => sum + share.units, 0);
  const rounded = new Set(
    [...shares]
      .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
      .slice(0, left)
      .map((share) => share.index),
  );
  return shares.map((share) => share.units + (rounded.has(share.index) ? 1 : 0));
}

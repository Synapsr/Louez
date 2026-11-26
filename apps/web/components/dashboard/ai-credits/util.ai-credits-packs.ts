/**
 * How the credit packs are presented wherever one is picked (the recharge
 * dialog, automatic recharge): the same "popular" pack and the same honest
 * savings everywhere.
 */

/** The part of a pack these rules read. */
export interface AiCreditsPackPrice {
  credits: number;
  priceCents: number;
}

/** The middle pack, a mild "recommended" nudge (the lower middle for an even count). */
export const popularPackIndex = (count: number): number =>
  count > 0 ? Math.floor((count - 1) / 2) : 0;

/** Price of one credit in a pack, in cents. */
export const packUnitCents = (pack: AiCreditsPackPrice): number =>
  pack.credits > 0 ? pack.priceCents / pack.credits : 0;

/**
 * Whole percent saved per credit against the least favorable pack (the
 * highest price per credit), or null under 1 %: that pack itself shows none.
 */
export const packSavingsPercent = (
  pack: AiCreditsPackPrice,
  packages: readonly AiCreditsPackPrice[],
): number | null => {
  const worst = Math.max(0, ...packages.map(packUnitCents));
  if (worst <= 0) return null;
  const percent = Math.round((1 - packUnitCents(pack) / worst) * 100);
  return percent >= 1 ? percent : null;
};

import type { ProcessorManifest } from "./manifest";

/**
 * Amounts in minor units, as Louez counts them everywhere (`currencyMinorFactor` of
 * `@louez/utils`, which `processor-amounts.test.ts` of apps/web holds this to): whole yen, cents,
 * thousandths of a dinar.
 */
// prettier-ignore
const ZERO_DECIMAL: ReadonlySet<string> = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
]);
const THREE_DECIMAL: ReadonlySet<string> = new Set(["BHD", "JOD", "KWD", "OMR", "TND"]);

/** The digits after the point of a currency: 0, 2 or 3. */
export function currencyDecimals(currency: string): 0 | 2 | 3 {
  const code = currency.toUpperCase();
  if (THREE_DECIMAL.has(code)) return 3;
  return ZERO_DECIMAL.has(code) ? 0 : 2;
}

/** Minor units as a processor's decimal amount: `125.00` EUR, `12500` JPY, `12.500` KWD. */
export function toDecimal(minor: number, currency: string): string {
  const decimals = currencyDecimals(currency);
  return (minor / 10 ** decimals).toFixed(decimals);
}

/** A processor's decimal amount in minor units. */
export const fromDecimal = (value: string | number, currency: string): number =>
  Math.round(Number(value) * 10 ** currencyDecimals(currency));

/**
 * The most of an amount a processor can charge, never more than asked: all of it, or its
 * whole units in a currency whose cents it does not take.
 */
export function chargeableMinor(
  manifest: ProcessorManifest,
  minor: number,
  currency: string,
): number {
  if (!manifest.wholeUnits?.has(currency.toUpperCase())) return minor;
  const unit = 10 ** currencyDecimals(currency);
  return Math.floor(minor / unit) * unit;
}

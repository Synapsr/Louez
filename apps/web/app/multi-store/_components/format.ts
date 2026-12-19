/**
 * Locale-aware count formatting for the multi-store view: "1 018" in French
 * instead of the hard-coded "1018".
 */
export const formatCount = (value: number, locale: string) =>
  new Intl.NumberFormat(locale).format(value);

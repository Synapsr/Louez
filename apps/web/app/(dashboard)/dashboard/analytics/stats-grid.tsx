/**
 * Locale number format of the analytics figures ("1 418", "10,3 %" in French).
 * French groups thousands with a narrow no-break space (U+202F) that the
 * dashboard font draws about 2 px wide, so "1 418" read as "1418"; the regular
 * no-break space keeps the figure readable and still never wraps.
 */
export const createAnalyticsNumberFormat = (locale: string, options?: Intl.NumberFormatOptions) => {
  const numberFormat = new Intl.NumberFormat(locale, options);
  return (value: number) => numberFormat.format(value).replace(/\u202f/g, "\u00a0");
};

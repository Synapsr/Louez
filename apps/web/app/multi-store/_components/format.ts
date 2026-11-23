/**
 * Locale-aware number formatting for the multi-store view: "+522,1 %",
 * "1 018" in French instead of the hard-coded "+522.1%" / "1018".
 * Whole percentages stay whole, anything else keeps one decimal (the rule of
 * the dashboard's trend badge).
 */
export const formatTrendPercent = (change: number, locale: string) =>
  new Intl.NumberFormat(locale, {
    style: 'percent',
    signDisplay: 'exceptZero',
    maximumFractionDigits: 1,
  }).format(change / 100)

export const formatCount = (value: number, locale: string) =>
  new Intl.NumberFormat(locale).format(value)

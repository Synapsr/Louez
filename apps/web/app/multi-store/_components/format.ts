import { formatCurrency } from "@louez/utils";

/**
 * Locale-aware count formatting for the multi-store view: "1 018" in French
 * instead of the hard-coded "1018".
 */
export const formatCount = (value: number, locale: string) =>
  new Intl.NumberFormat(locale).format(value);

/**
 * An amount summed across stores: in their currency when they share one
 * ("1 234,50 €", "$1,234.50"), as a bare number when they do not, since a
 * sum of euros and dollars is in neither.
 */
export const formatMultiStoreAmount = (amount: number, currency: string | null, locale: string) =>
  currency
    ? formatCurrency(amount, currency, locale)
    : new Intl.NumberFormat(locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(amount);

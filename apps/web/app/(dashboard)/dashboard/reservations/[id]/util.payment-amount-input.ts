/**
 * The amount fields of the payments card are text fields, so that a prefilled
 * amount reads as the store writes it ("142,05" in French, never "142.05").
 * These two functions go from a number to that text and back to the plain
 * decimal the payment writes judge (`typedAmount`, `paymentAmount`).
 */

/** An amount as an input shows it: the locale's decimal mark, no grouping, no symbol. */
export const formatAmountInput = (amount: number, locale: string, decimals: number): string =>
  new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: false,
  }).format(amount);

/**
 * What the store typed, as a plain decimal: blanks dropped, and of a comma
 * and a dot the last one is the decimal mark ("1 234,50", "1.234,50" and
 * "1,234.50" all give "1234.50"). Anything else is left as typed, for the
 * write to refuse.
 */
export const parseAmountInput = (text: string): string => {
  const compact = text.replace(/[\s  ]/g, "");
  const decimalMark = compact.lastIndexOf(",") > compact.lastIndexOf(".") ? "," : ".";
  const groupMark = decimalMark === "," ? "." : ",";
  return compact.split(groupMark).join("").replace(decimalMark, ".");
};

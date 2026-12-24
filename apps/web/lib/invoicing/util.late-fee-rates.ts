import type { InvoiceLineSnapshot } from "@louez/types";

import { type LateFeeRate, scaleInvoiceLines } from "./core";

/**
 * Which tax rates a payment of late fees is invoiced at. Each return charges its
 * fees at its own items' rates, and is paid when the customer pays: a payment
 * goes to what no invoice has billed yet, never again to a fee an earlier one
 * did. What each payment was assigned is what its invoice's lines say, one per
 * rate: they are the record this reads back.
 */

/** The invoice of a late fee payment, and what became of it since. */
export interface InvoicedLateFee {
  lines: InvoiceLineSnapshot[];
  /** The lines of the credit notes issued on it. */
  credited: InvoiceLineSnapshot[];
  /** Given back since and in no credit note yet, in hundredths. */
  toCredit: number;
}

const hundredths = (amount: string) => Math.round(Number(amount) * 100);
const keyOf = (taxRate: string | null) => Number(taxRate ?? 0).toFixed(2);

const add = (
  totals: Map<string, number>,
  lines: readonly InvoiceLineSnapshot[],
  sign: 1 | -1,
): void => {
  for (const line of lines) {
    const key = keyOf(line.taxRate);
    totals.set(key, (totals.get(key) ?? 0) + sign * hundredths(line.totalInclTax));
  }
};

/**
 * What is left to invoice at each rate, in rate order: the fees owed less what
 * the invoices bill, their credit notes taken off. All of them when nothing is
 * left: a payment beyond what is owed is still invoiced as a late fee.
 */
export function lateFeeRatesToInvoice(
  /** The fees the returns charged; a null rate is outside tax. */
  owed: ReadonlyArray<{ taxRate: string | null; amount: string }>,
  invoiced: readonly InvoicedLateFee[],
): LateFeeRate[] {
  const billed = new Map<string, number>();
  for (const { lines, credited, toCredit } of invoiced) {
    add(billed, lines, 1);
    add(billed, credited, -1);
    if (toCredit > 0) add(billed, scaleInvoiceLines(lines, (toCredit / 100).toFixed(2)), -1);
  }
  // Outside tax and at 0 % are one rate on an invoice.
  const byRate = new Map<string, number>();
  for (const { taxRate, amount } of owed) {
    byRate.set(keyOf(taxRate), (byRate.get(keyOf(taxRate)) ?? 0) + hundredths(amount));
  }
  const ratesWith = (amountOf: (key: string, amount: number) => number): LateFeeRate[] =>
    [...byRate]
      .sort(([a], [b]) => Number(a) - Number(b))
      .flatMap(([taxRate, total]) => {
        const amount = amountOf(taxRate, total);
        return amount > 0 ? [{ taxRate, amount: (amount / 100).toFixed(2) }] : [];
      });
  const left = ratesWith((taxRate, total) => total - (billed.get(taxRate) ?? 0));
  return left.length > 0 ? left : ratesWith((_, total) => total);
}

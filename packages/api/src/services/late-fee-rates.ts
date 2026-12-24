import type { InvoiceLineSnapshot } from "@louez/types";
import { scaleInvoiceLines, shareOut } from "@louez/utils";

/**
 * Late fees by tax rate: what is owed at each, and what the invoices already
 * bill. Each return charges its fees at its own items' rates, and is paid when
 * the customer pays: a payment is invoiced at the rates no invoice has billed
 * yet, never again at one an earlier invoice did, and what is owed at a rate is
 * never brought under what an invoice bills there, which only a credit note
 * corrects. The lines of each invoice, one per rate, are the record of what its
 * payment was assigned. Pure: `late-fee-invoices.ts` reads what these take.
 *
 * Amounts are in hundredths; a rate is its two decimals ("20.00"), outside tax
 * and at 0 % being one, as on an invoice.
 */

/** Late fees left to invoice at a tax rate ("20.00"), tax included. */
export interface LateFeeRate {
  taxRate: string;
  amount: string;
}

/** A fee as its rate reads it: a null rate is outside tax. */
export interface RatedLateFee {
  taxRate: string | null;
  amount: string;
}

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

const sumByRate = (
  rows: ReadonlyArray<{ taxRate: string | null; amount: number }>,
): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const { taxRate, amount } of rows) {
    totals.set(keyOf(taxRate), (totals.get(keyOf(taxRate)) ?? 0) + amount);
  }
  return totals;
};

const ofLines = (lines: readonly InvoiceLineSnapshot[], sign: 1 | -1) =>
  lines.map((line) => ({
    taxRate: line.taxRate,
    amount: sign * hundredths(line.totalInclTax),
  }));

/** What the invoices of late fee payments bill at each rate, their credit notes taken off. */
export const lateFeesBilled = (invoiced: readonly InvoicedLateFee[]): Map<string, number> =>
  sumByRate(
    invoiced.flatMap(({ lines, credited, toCredit }) => [
      ...ofLines(lines, 1),
      ...ofLines(credited, -1),
      ...(toCredit > 0 ? ofLines(scaleInvoiceLines(lines, (toCredit / 100).toFixed(2)), -1) : []),
    ]),
  );

/**
 * What is left to invoice at each rate, in rate order: the fees owed less what
 * the invoices bill. All of them when nothing is left: a payment beyond what is
 * owed is still invoiced as a late fee. No rate is billed above what is owed
 * there: every write that lowers a fee keeps to it (`shareLateFeeByRate`,
 * `billedAboveOwed`).
 */
export function lateFeeRatesToInvoice(
  owed: readonly RatedLateFee[],
  invoiced: readonly InvoicedLateFee[],
): LateFeeRate[] {
  const billed = lateFeesBilled(invoiced);
  const byRate = sumByRate(owed.map((fee) => ({ ...fee, amount: hundredths(fee.amount) })));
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

/**
 * Whether the invoices bill more than `left` would leave owed, at a rate of the
 * fees as they are (`fees`) or in all: an invoice issued while the store charged
 * no tax bills at 0 % what a fee owes at its own rate.
 */
export function billedAboveOwed(
  fees: readonly RatedLateFee[],
  left: readonly RatedLateFee[],
  billed: ReadonlyMap<string, number>,
): boolean {
  const after = sumByRate(left.map((fee) => ({ ...fee, amount: hundredths(fee.amount) })));
  const sum = (totals: ReadonlyMap<string, number>) =>
    [...totals.values()].reduce((total, amount) => total + amount, 0);
  return (
    sum(billed) > sum(after) ||
    fees.some(({ taxRate }) => (billed.get(keyOf(taxRate)) ?? 0) > (after.get(keyOf(taxRate)) ?? 0))
  );
}

/**
 * A new total shared over the fees by what the rule gave each, in hundredths, no
 * rate under what the invoices already bill there: such a rate keeps exactly
 * that, and the others share the rest. `unit`, the currency's minor unit in
 * hundredths. The parts add up to the total.
 */
export function shareLateFeeByRate(
  total: number,
  fees: ReadonlyArray<{ taxRate: string | null; computed: number }>,
  billed: ReadonlyMap<string, number>,
  unit: number,
): number[] {
  const rates = [
    ...sumByRate(fees.map((fee) => ({ taxRate: fee.taxRate, amount: fee.computed }))),
  ].map(([taxRate, weight]) => ({
    taxRate,
    weight,
    least: Math.round((billed.get(taxRate) ?? 0) / unit),
  }));
  const shares = new Map<string, number>();
  let left = Math.round(total / unit);
  let sharing = rates;
  // A rate brought up to its invoices leaves less to the others: shared again.
  for (;;) {
    const parts = shareOut(
      left,
      sharing.map((rate) => rate.weight),
    );
    const short = sharing.filter((rate, index) => (parts[index] ?? 0) < rate.least);
    if (short.length === 0 || short.length === sharing.length) {
      for (const [index, rate] of sharing.entries()) shares.set(rate.taxRate, parts[index] ?? 0);
      break;
    }
    for (const rate of short) {
      shares.set(rate.taxRate, rate.least);
      left -= rate.least;
    }
    sharing = sharing.filter((rate) => !short.includes(rate));
  }
  const amounts = fees.map(() => 0);
  for (const { taxRate } of rates) {
    const own = fees.flatMap((fee, index) => (keyOf(fee.taxRate) === taxRate ? [index] : []));
    const parts = shareOut(
      shares.get(taxRate) ?? 0,
      own.map((index) => fees[index]?.computed ?? 0),
    );
    for (const [position, index] of own.entries()) amounts[index] = (parts[position] ?? 0) * unit;
  }
  return amounts;
}

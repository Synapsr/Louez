import type { InvoiceLineSnapshot } from "@louez/types";

const toCents = (value: string): number => Math.round(Number(value) * 100);
const fromCents = (value: number): string => (value / 100).toFixed(2);

const totalInclTaxCents = (lines: readonly InvoiceLineSnapshot[]): number =>
  lines.reduce((total, line) => total + toCents(line.totalInclTax), 0);

function getPositiveAdjustmentIndex(lines: readonly InvoiceLineSnapshot[]): number {
  for (let index = lines.length - 1; index >= 0; index--) {
    if (toCents(lines[index].totalInclTax) > 0) return index;
  }
  return Math.max(0, lines.length - 1);
}

/**
 * An invoice's lines brought to another total, tax included, each in proportion,
 * to the cent: a payment of part of a rental, or a credit note on its invoice.
 */
export function scaleInvoiceLines(
  lines: readonly InvoiceLineSnapshot[],
  targetAmountInclTax: string,
): InvoiceLineSnapshot[] {
  const sourceTotalCents = totalInclTaxCents(lines);
  const targetTotalCents = toCents(targetAmountInclTax);

  if (sourceTotalCents <= 0) {
    throw new Error("Cannot proportionally scale an invoice with a non-positive total");
  }
  if (targetTotalCents <= 0) {
    throw new Error("Invoice amount must be positive");
  }

  const ratio = targetTotalCents / sourceTotalCents;
  const scaled = lines.map((line) => {
    const totalExclTaxCents = Math.round(toCents(line.totalExclTax) * ratio);
    const taxAmountCents = Math.round(toCents(line.taxAmount) * ratio);
    const quantity = Number(line.quantity);
    const safeQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;

    return {
      ...line,
      unitPriceExclTax: fromCents(Math.round(totalExclTaxCents / safeQuantity)),
      totalExclTax: fromCents(totalExclTaxCents),
      taxAmount: fromCents(taxAmountCents),
      totalInclTax: fromCents(totalExclTaxCents + taxAmountCents),
    };
  });

  const roundingDifference = targetTotalCents - totalInclTaxCents(scaled);
  if (roundingDifference !== 0 && scaled.length > 0) {
    const index = getPositiveAdjustmentIndex(scaled);
    const line = scaled[index];
    const adjustedExclTaxCents = toCents(line.totalExclTax) + roundingDifference;
    const quantity = Number(line.quantity);
    const safeQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
    scaled[index] = {
      ...line,
      unitPriceExclTax: fromCents(Math.round(adjustedExclTaxCents / safeQuantity)),
      totalExclTax: fromCents(adjustedExclTaxCents),
      totalInclTax: fromCents(adjustedExclTaxCents + toCents(line.taxAmount)),
    };
  }

  return scaled;
}

import {
  formatTaxRate,
  getReservationTotalsRows,
  toReservationTotalsAmounts,
  type ReservationTotalsRowKind,
  type StoredReservationTotals,
} from "@/lib/reservations/util.reservation-totals-rows";

import type { ContractTranslations } from "./contract";

export interface ContractTotalsRow {
  kind: ReservationTotalsRowKind;
  label: string;
  /** Signed: a discount is negative. */
  amount: number;
}

/**
 * The contract's totals, labelled, in the order every line adds up
 * (`getReservationTotalsRows`): never the tax split above a delivery fee it
 * already includes. `formatLocale` is the Intl locale the tax rate is
 * written in.
 */
export const getContractTotalsRows = (
  reservation: StoredReservationTotals,
  totals: ContractTranslations["totals"],
  formatLocale: string,
): ContractTotalsRow[] => {
  const amounts = toReservationTotalsAmounts(reservation);
  const { mode, rows } = getReservationTotalsRows(amounts);
  const rate = formatTaxRate(amounts.taxRate, formatLocale);
  const labels: Record<ReservationTotalsRowKind, string> = {
    itemsSubtotal:
      mode === "exclusive"
        ? totals.subtotalHT
        : mode === "inclusive"
          ? totals.subtotalTTC
          : totals.subtotal,
    discount: totals.discount,
    deliveryFee: totals.deliveryFee,
    totalExclTax: totals.totalHT,
    tax: totals.tax.replace("{rate}", rate),
    total: mode === "untaxed" ? totals.total : totals.totalTTC,
    includedExclTax: totals.includedHT,
    includedTax: totals.includedTax.replace("{rate}", rate),
    deposit: totals.deposit,
  };
  return rows.map((row) => ({ ...row, label: labels[row.kind] }));
};

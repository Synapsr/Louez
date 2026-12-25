import { isReservationDelivered, type ReservationLegFields } from "@louez/utils";

import type { getEmailTranslations } from "@/lib/email/i18n";
import {
  formatTaxRate,
  getReservationTotalsRows,
  isFreeDeliveryRow,
  type ReservationTotalsRowKind,
} from "@/lib/reservations/util.reservation-totals-rows";

import type { ItemsTableTotal } from "./items-table";

/** The amounts a reservation e-mail's totals add up from. */
export interface ReservationEmailAmounts extends ReservationLegFields {
  /** The lines and the insurance, before the discount and the delivery fee. */
  subtotal: number;
  discountAmount?: number | null;
  deliveryFee?: number | null;
  /** The rental's total, tax included; never the deposit. */
  total: number;
  deposit?: number | null;
  taxRate?: number | null;
  subtotalExclTax?: number | null;
  taxAmount?: number | null;
  taxDisplayMode?: "inclusive" | "exclusive" | null;
}

type CommonMessages = ReturnType<typeof getEmailTranslations>["common"];

/**
 * The totals rows of a reservation e-mail, in the order every line adds up
 * (`getReservationTotalsRows`): the total stands out, the tax it includes
 * reads quieter beneath it, the deposit comes apart.
 */
export const getReservationEmailTotals = (
  amounts: ReservationEmailAmounts,
  tc: CommonMessages,
  locale: string,
): ItemsTableTotal[] => {
  const { mode, rows, taxRate } = getReservationTotalsRows({
    subtotalAmount: amounts.subtotal,
    totalAmount: amounts.total,
    discountAmount: amounts.discountAmount,
    deliveryFee: amounts.deliveryFee,
    isDelivered: isReservationDelivered(amounts),
    depositAmount: amounts.deposit,
    subtotalExclTax: amounts.subtotalExclTax,
    taxAmount: amounts.taxAmount,
    taxRate: amounts.taxRate,
    taxDisplayMode: amounts.taxDisplayMode,
  });
  // No rate named when the amounts do not bear the reservation's out.
  const rate = taxRate === null ? null : formatTaxRate(taxRate, locale);
  const labels: Record<ReservationTotalsRowKind, string> = {
    itemsSubtotal:
      mode === "exclusive"
        ? tc.subtotalExclTax
        : mode === "inclusive"
          ? tc.subtotalInclTax
          : tc.subtotal,
    discount: tc.discount,
    deliveryFee: tc.deliveryFee,
    totalExclTax: tc.totalExclTax,
    tax: rate === null ? tc.taxAmountNoRate : tc.taxAmount.replace("{rate}", rate),
    total: tc.totalToPay,
    includedExclTax: tc.includedExclTax,
    includedTax: rate === null ? tc.includedTaxNoRate : tc.includedTax.replace("{rate}", rate),
    deposit: tc.deposit,
  };

  return rows.map((row) => ({
    label: labels[row.kind],
    amount: row.amount,
    ...(isFreeDeliveryRow(row) && { value: tc.free }),
    tone:
      row.kind === "total"
        ? "strong"
        : row.kind === "includedExclTax" || row.kind === "includedTax"
          ? "subtle"
          : undefined,
  }));
};

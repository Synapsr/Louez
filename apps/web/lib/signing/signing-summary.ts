import {
  getReservationTotalsRows,
  toReservationTotalsAmounts,
} from "@/lib/reservations/util.reservation-totals-rows";

import type { DocumentSnapshot } from "./document-snapshot";

/** What the contract's total adds to its lines, or takes off them. */
export interface SigningCharge {
  /** `adjustment`: what the lines and the other charges leave unexplained. */
  kind: "discount" | "deliveryFee" | "adjustment" | "tax";
  /** Signed as it adds up: a discount is negative. Zero for a free delivery alone. */
  amount: number;
}

/**
 * What a signing link's page shows of its document, from the snapshot its PDF
 * is rendered from: the contract's period, the lines and charges its total
 * adds up from, or the report's findings item by item. Nothing else of the
 * reservation (its notes, its payments, the team's history) reaches the page.
 */
export type SigningSummary = {
  store: { name: string; logoUrl: string | null };
  reservationNumber: string;
  customerName: string;
  timezone: string | null;
} & (
  | {
      kind: "contract";
      startDate: Date;
      endDate: Date;
      currency: string;
      items: Array<{ id: string; name: string; quantity: number; totalPrice: number }>;
      /** With the lines, they add up to the total. */
      charges: SigningCharge[];
      /** The rate the tax charge names; null when the amounts do not bear one out. */
      taxRate: number | null;
      total: number;
      deposit: number;
    }
  | {
      kind: "inspection";
      items: Array<{ id: string; name: string; condition: string | null; notes: string | null }>;
      hasDamage: boolean;
    }
);

const roundToCents = (amount: number): number => Math.round(amount * 100) / 100;

/**
 * The charges between the contract's lines and its total, in the order its PDF
 * prints them. Tax counts only on prices before tax: otherwise the lines hold
 * it. The discount is the one applied, which the engine may cap below the one
 * asked.
 */
const chargesOf = (
  amounts: ReturnType<typeof toReservationTotalsAmounts>,
  itemsTotal: number,
): { charges: SigningCharge[]; taxRate: number | null } => {
  const { rows, taxRate } = getReservationTotalsRows(amounts);
  const tax = rows.find((row) => row.kind === "tax")?.amount ?? 0;
  const deliveryFee = Math.max(amounts.deliveryFee ?? 0, 0);
  const unexplained = roundToCents(amounts.totalAmount - tax - deliveryFee - itemsTotal);
  const discount = Math.min(Math.max(-unexplained, 0), Math.max(amounts.discountAmount ?? 0, 0));
  const charges: SigningCharge[] = [
    { kind: "discount", amount: -discount },
    { kind: "deliveryFee", amount: deliveryFee },
    { kind: "adjustment", amount: roundToCents(unexplained + discount) },
    { kind: "tax", amount: tax },
  ];
  return {
    charges: charges.filter(
      (charge) =>
        charge.amount !== 0 || (charge.kind === "deliveryFee" && amounts.isDelivered === true),
    ),
    taxRate,
  };
};

export function signingSummaryOf(snapshot: DocumentSnapshot): SigningSummary {
  if (snapshot.type === "contract") {
    const { content } = snapshot;
    const amounts = toReservationTotalsAmounts(content.reservation);
    const items = content.items.map((item) => ({
      id: item.id,
      name: item.productSnapshot.name,
      quantity: item.quantity,
      totalPrice: Number(item.totalPrice),
    }));
    const itemsTotal = items.reduce((sum, item) => sum + item.totalPrice, 0);
    return {
      store: { name: content.store.name, logoUrl: content.store.logoUrl },
      reservationNumber: content.reservation.number,
      customerName: `${content.customer.firstName} ${content.customer.lastName}`.trim(),
      timezone: content.timezone,
      kind: "contract",
      startDate: content.reservation.startDate,
      endDate: content.reservation.endDate,
      currency: content.currency,
      items,
      ...chargesOf(amounts, itemsTotal),
      total: amounts.totalAmount,
      deposit: amounts.depositAmount ?? 0,
    };
  }
  const { content } = snapshot;
  return {
    store: { name: content.store.name, logoUrl: content.store.logoUrl },
    reservationNumber: content.inspection.reservationNumber,
    customerName: content.inspection.customerName,
    timezone: content.timezone,
    kind: "inspection",
    items: content.items.map((item) => ({
      id: item.id,
      name: item.productName,
      condition: item.condition,
      notes: item.notes,
    })),
    hasDamage: content.inspection.hasDamage,
  };
}

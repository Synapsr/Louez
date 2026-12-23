import type { DocumentSnapshot } from "./document-snapshot";

/**
 * What a signing link's page shows of its document, from the snapshot its PDF
 * is rendered from: the contract's period, lines and amounts, or the report's
 * findings item by item. Nothing else of the reservation (its notes, its
 * payments, the team's history) reaches the page.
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
      total: number;
      deposit: number;
    }
  | {
      kind: "inspection";
      items: Array<{ id: string; name: string; condition: string | null; notes: string | null }>;
      hasDamage: boolean;
    }
);

export function signingSummaryOf(snapshot: DocumentSnapshot): SigningSummary {
  if (snapshot.type === "contract") {
    const { content } = snapshot;
    return {
      store: { name: content.store.name, logoUrl: content.store.logoUrl },
      reservationNumber: content.reservation.number,
      customerName: `${content.customer.firstName} ${content.customer.lastName}`.trim(),
      timezone: content.timezone,
      kind: "contract",
      startDate: content.reservation.startDate,
      endDate: content.reservation.endDate,
      currency: content.currency,
      items: content.items.map((item) => ({
        id: item.id,
        name: item.productSnapshot.name,
        quantity: item.quantity,
        totalPrice: Number(item.totalPrice),
      })),
      total: Number(content.reservation.totalAmount),
      deposit: Number(content.reservation.depositAmount),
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

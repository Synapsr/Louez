import { and, asc, eq } from "drizzle-orm";

import type { OpenedSigningLink } from "@louez/api/services/signing-links";
import {
  customers,
  db,
  inspectionItems,
  inspections,
  reservationItems,
  reservations,
  stores,
} from "@louez/db";

/**
 * What a signing link's page shows of its document, read as it stands: the
 * contract's period, lines and amounts, or the report's findings item by item.
 * Nothing else of the reservation (its notes, its payments, the team's
 * history) reaches the page.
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
      damageDescription: string | null;
    }
);

export async function readSigningSummary(
  link: Pick<OpenedSigningLink, "storeId" | "reservationId" | "inspectionId" | "documentType">,
): Promise<SigningSummary | null> {
  const [row] = await db
    .select({
      number: reservations.number,
      startDate: reservations.startDate,
      endDate: reservations.endDate,
      currency: reservations.currency,
      totalAmount: reservations.totalAmount,
      depositAmount: reservations.depositAmount,
      firstName: customers.firstName,
      lastName: customers.lastName,
      storeName: stores.name,
      logoUrl: stores.logoUrl,
      settings: stores.settings,
    })
    .from(reservations)
    .innerJoin(stores, eq(stores.id, reservations.storeId))
    .innerJoin(customers, eq(customers.id, reservations.customerId))
    .where(and(eq(reservations.id, link.reservationId), eq(reservations.storeId, link.storeId)))
    .limit(1);
  if (!row) return null;
  const common = {
    store: { name: row.storeName, logoUrl: row.logoUrl },
    reservationNumber: row.number,
    customerName: `${row.firstName} ${row.lastName}`.trim(),
    timezone: row.settings?.timezone ?? null,
  };

  if (link.documentType === "contract") {
    const items = await db
      .select({
        id: reservationItems.id,
        productSnapshot: reservationItems.productSnapshot,
        quantity: reservationItems.quantity,
        totalPrice: reservationItems.totalPrice,
      })
      .from(reservationItems)
      .where(eq(reservationItems.reservationId, link.reservationId))
      .orderBy(asc(reservationItems.createdAt), asc(reservationItems.id));
    return {
      ...common,
      kind: "contract",
      startDate: row.startDate,
      endDate: row.endDate,
      currency: row.currency ?? row.settings?.currency ?? "EUR",
      items: items.map((item) => ({
        id: item.id,
        name: item.productSnapshot.name,
        quantity: item.quantity,
        totalPrice: Number(item.totalPrice),
      })),
      total: Number(row.totalAmount),
      deposit: Number(row.depositAmount),
    };
  }

  if (!link.inspectionId) return null;
  const [inspection] = await db
    .select({
      hasDamage: inspections.hasDamage,
      damageDescription: inspections.damageDescription,
    })
    .from(inspections)
    .where(eq(inspections.id, link.inspectionId))
    .limit(1);
  if (!inspection) return null;
  const items = await db
    .select({
      id: inspectionItems.id,
      productSnapshot: inspectionItems.productSnapshot,
      overallCondition: inspectionItems.overallCondition,
      notes: inspectionItems.notes,
    })
    .from(inspectionItems)
    .where(eq(inspectionItems.inspectionId, link.inspectionId))
    .orderBy(asc(inspectionItems.createdAt), asc(inspectionItems.id));
  return {
    ...common,
    kind: "inspection",
    items: items.map((item) => ({
      id: item.id,
      name: item.productSnapshot.unitIdentifier
        ? `${item.productSnapshot.name} — ${item.productSnapshot.unitIdentifier}`
        : item.productSnapshot.name,
      condition: item.overallCondition,
      notes: item.notes,
    })),
    hasDamage: inspection.hasDamage,
    damageDescription: inspection.damageDescription,
  };
}

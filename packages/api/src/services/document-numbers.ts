import {
  db,
  documentSequences,
  inspections,
  reservations,
  stores,
  type DocumentNumberSeries,
  type Transaction,
} from "@louez/db";
import { toStoreDate } from "@louez/utils";
import { and, eq, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import type { SignedDocumentTarget } from "../platform/ports/signed-documents";

/**
 * The numbers of a store's contracts (`2026-0042`) and inspection reports
 * (`EDL-2026-0007`), one series each per year (`document_sequences`), the year
 * on the store's clock. A document is given its number the first time it is
 * shown or signed, under its reservation's lock, then keeps it: every version
 * of a contract, every signature of a report prints the same one.
 */

const pad = (sequence: number) => sequence.toString().padStart(4, "0");

const FORMATS: Record<DocumentNumberSeries, (year: number, sequence: number) => string> = {
  contract: (year, sequence) => `${year}-${pad(sequence)}`,
  inspection: (year, sequence) => `EDL-${year}-${pad(sequence)}`,
};

/** The series' next number for the store's year, taken once: never given twice, even to concurrent writes. */
async function claimDocumentNumber(
  tx: Transaction,
  storeId: string,
  series: DocumentNumberSeries,
): Promise<string> {
  const [store] = await tx
    .select({ settings: stores.settings })
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1);
  const year = Number(toStoreDate(new Date(), store?.settings?.timezone).slice(0, 4));
  await tx
    .insert(documentSequences)
    .values({ id: nanoid(), storeId, series, year, nextNumber: 2 })
    .onDuplicateKeyUpdate({
      set: { nextNumber: sql`${documentSequences.nextNumber} + 1`, updatedAt: new Date() },
    });
  const [sequence] = await tx
    .select({ nextNumber: documentSequences.nextNumber })
    .from(documentSequences)
    .where(
      and(
        eq(documentSequences.storeId, storeId),
        eq(documentSequences.series, series),
        eq(documentSequences.year, year),
      ),
    )
    .limit(1);
  if (!sequence) throw new Error("Document sequence could not be read after its claim");
  return FORMATS[series](year, sequence.nextNumber - 1);
}

/**
 * The number of the target's document, given now when it has none. In the
 * caller's transaction, after the reservation's lock. Null when the document
 * is gone.
 */
export async function documentNumberOf(
  tx: Transaction,
  target: SignedDocumentTarget,
): Promise<string | null> {
  if (target.type === "contract") {
    const [reservation] = await tx
      .select({ storeId: reservations.storeId, number: reservations.contractNumber })
      .from(reservations)
      .where(eq(reservations.id, target.reservationId))
      .for("update");
    if (!reservation) return null;
    if (reservation.number) return reservation.number;
    const number = await claimDocumentNumber(tx, reservation.storeId, "contract");
    await tx
      .update(reservations)
      .set({ contractNumber: number })
      .where(eq(reservations.id, target.reservationId));
    return number;
  }
  const [inspection] = await tx
    .select({ storeId: inspections.storeId, number: inspections.reportNumber })
    .from(inspections)
    .where(
      and(
        eq(inspections.id, target.inspectionId),
        eq(inspections.reservationId, target.reservationId),
      ),
    )
    .for("update");
  if (!inspection) return null;
  if (inspection.number) return inspection.number;
  const number = await claimDocumentNumber(tx, inspection.storeId, "inspection");
  await tx
    .update(inspections)
    .set({ reportNumber: number })
    .where(eq(inspections.id, target.inspectionId));
  return number;
}

/** The number of the target's document, given in a transaction of its own when it has none. */
export const ensureDocumentNumber = (target: SignedDocumentTarget): Promise<string | null> =>
  db.transaction(async (tx) => {
    const [reservation] = await tx
      .select({ id: reservations.id })
      .from(reservations)
      .where(eq(reservations.id, target.reservationId))
      .for("update");
    return reservation ? documentNumberOf(tx, target) : null;
  });

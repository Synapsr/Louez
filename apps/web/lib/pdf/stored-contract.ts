import { and, desc, eq, isNotNull } from "drizzle-orm";

import { db, documents, reservations } from "@louez/db";

import { storedPdfBuffer } from "./util.stored-pdf";

/**
 * The contract an archived reservation keeps: its stored document and PDF, as
 * they were stored: the newest version the customer signed, or else its
 * working copy. Whoever downloads it (the dashboard, the customer's account,
 * the marketplace), it is served as it is and never rendered again
 * (`generateContract` returns it too). Null when the reservation is not
 * archived or has no stored contract: one without is rendered once, as usual.
 * `pdf` is null when the stored file is not one Louez can read back.
 */
export async function readArchivedContract(reservationId: string) {
  const [row] = await db
    .select({ id: documents.id })
    .from(documents)
    .innerJoin(reservations, eq(reservations.id, documents.reservationId))
    .where(
      and(
        eq(documents.reservationId, reservationId),
        eq(documents.type, "contract"),
        isNotNull(reservations.archivedAt),
      ),
    )
    // A signed version first, the newest; the working copy (no version) last.
    .orderBy(desc(documents.version))
    .limit(1);
  if (!row) return null;
  const document = await db.query.documents.findFirst({ where: eq(documents.id, row.id) });
  if (!document) return null;
  return { document, pdf: storedPdfBuffer(document) };
}

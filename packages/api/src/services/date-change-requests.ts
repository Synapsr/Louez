import { and, desc, eq } from "drizzle-orm";
import { db, reservationActivity, reservations, type Transaction } from "@louez/db";
import {
  canRequestDateChange,
  dateChangeRequestSchema,
  getDateChangeRequests,
  getDateChangeResolution,
} from "@louez/validations";

import { dateChangeRequestErrors } from "../contracts/reservation-actions";
import { reservationErrors } from "../contracts/reservations";

/**
 * Settles the reservation's pending return-date requests after a change of
 * its dates or status, in the caller's transaction.
 */
export const resolveDateChangeRequests = async (
  tx: Transaction,
  reservationId: string,
  startDate: Date,
  endDate: Date,
  reservationStatus: string,
): Promise<void> => {
  const rows = await tx
    .select({ id: reservationActivity.id, metadata: reservationActivity.metadata })
    .from(reservationActivity)
    .where(eq(reservationActivity.reservationId, reservationId))
    .orderBy(desc(reservationActivity.createdAt));
  for (const request of getDateChangeRequests(rows).filter(
    (request) => request.status === "pending",
  )) {
    const status = canRequestDateChange(reservationStatus)
      ? getDateChangeResolution(request, startDate, endDate)
      : "superseded";
    if (status === "pending") continue;
    const { id, ...metadata } = request;
    await tx
      .update(reservationActivity)
      .set({
        metadata: {
          ...metadata,
          status,
          reviewedAt: new Date().toISOString(),
        },
      })
      .where(
        and(eq(reservationActivity.id, id), eq(reservationActivity.reservationId, reservationId)),
      );
  }
};

/** The store turns down a customer's pending return-date request, under the reservation's lock. */
export async function rejectDateChangeRequest(input: {
  storeId: string;
  reservationId: string;
  requestId: string;
}): Promise<void> {
  const { storeId, reservationId, requestId } = input;
  const own = and(
    eq(reservationActivity.id, requestId),
    eq(reservationActivity.reservationId, reservationId),
  );
  await db.transaction(async (tx) => {
    const [reservation] = await tx
      .select({ id: reservations.id })
      .from(reservations)
      .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)))
      .for("update");
    if (!reservation) throw reservationErrors.notFound(reservationId);

    const [row] = await tx
      .select({ metadata: reservationActivity.metadata })
      .from(reservationActivity)
      .where(own);
    const request = dateChangeRequestSchema.safeParse(row?.metadata);
    if (!request.success || request.data.status !== "pending") {
      throw dateChangeRequestErrors.notPending(requestId);
    }
    await tx
      .update(reservationActivity)
      .set({
        metadata: { ...request.data, status: "rejected", reviewedAt: new Date().toISOString() },
      })
      .where(own);
  });
}

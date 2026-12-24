import "server-only";

import { and, eq, inArray, isNotNull, isNull, type SQL } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  db,
  markReservation,
  payments,
  reservationActivity,
  reservations,
  runReservationOnlyChange,
  type Transaction,
} from "@louez/db";
import { isProcessorKey, type ProcessorKey } from "@louez/payments/manifests";

import { fromStripeCents } from "@/lib/stripe";

/**
 * The deposits a customer leaves on the store's own processor, as `payments` rows. One row
 * per page: `deposit` and `pending` while the page is open, then what the processor said of
 * it: a `deposit` paid, or a `deposit_hold` their card carries. A refund asked of the
 * processor is a `deposit_return` linked to the deposit it gives back. Every write is under
 * the reservation's lock, on a row still in the state it was read in: heard twice, or by
 * two at once, it is written once.
 */
const columns = {
  id: payments.id,
  reservationId: payments.reservationId,
  storeId: reservations.storeId,
  type: payments.type,
  status: payments.status,
  processor: payments.processor,
  processorPaymentId: payments.processorPaymentId,
  sessionId: payments.checkoutSessionId,
  amount: payments.amount,
  currency: payments.currency,
  grossMinor: payments.grossMinor,
  capturedAmount: payments.capturedAmount,
  releaseOwedAt: payments.releaseOwedAt,
  refundOfPaymentId: payments.refundOfPaymentId,
  notes: payments.notes,
  createdAt: payments.createdAt,
};

/** A row of the store's own processor, whose processor this Louez knows. */
export type DepositRow = Omit<Awaited<ReturnType<typeof select>>[number], "processor"> & {
  processor: ProcessorKey;
};

const select = (executor: Pick<Transaction, "select">) =>
  executor
    .select(columns)
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId));

export async function readDepositRows(
  where: SQL | undefined,
  { limit = 100, executor = db }: { limit?: number; executor?: Pick<Transaction, "select"> } = {},
): Promise<DepositRow[]> {
  const rows = await select(executor)
    .where(and(isNotNull(payments.processor), where))
    .orderBy(payments.updatedAt)
    .limit(limit);
  return rows.flatMap((row) =>
    isProcessorKey(row.processor) ? [{ ...row, processor: row.processor }] : [],
  );
}

/** A page opened for a deposit, whose end Louez does not know. */
export const openDepositPage = and(
  eq(payments.type, "deposit"),
  isNotNull(payments.checkoutSessionId),
  inArray(payments.status, ["pending", "cancelled"]),
  isNull(payments.sessionSettledAt),
);

/** An amount a customer's card carries, on its way out or not. */
export const liveDepositHold = and(
  eq(payments.type, "deposit_hold"),
  eq(payments.status, "authorized"),
);

/** What the store kept of a deposit, that the processor is still charging. */
export const pendingDepositCapture = and(
  eq(payments.type, "deposit_capture"),
  eq(payments.method, "online"),
  eq(payments.status, "pending"),
);

/** A refund asked of the processor, whose end Louez does not know. */
export const pendingDepositRefund = and(
  eq(payments.type, "deposit_return"),
  eq(payments.method, "online"),
  eq(payments.status, "pending"),
);

type RowScope = Pick<DepositRow, "id" | "reservationId" | "storeId">;

/** The row's reservation, under its lock. */
export interface LockedDeposit {
  tx: Transaction;
  now: Date;
  reservation: {
    status: string;
    depositStatus: string | null;
    currency: string | null;
    archivedAt: Date | null;
  };
  /** A line of the reservation's history about this row. */
  log: (
    type: (typeof reservationActivity.$inferInsert)["activityType"],
    metadata: Record<string, unknown>,
    userId?: string | null,
  ) => Promise<void>;
}

/** Runs `write` under the reservation's lock; undefined once the reservation is gone. */
export const writeUnderLock = <T>(
  row: RowScope,
  write: (locked: LockedDeposit) => Promise<T>,
): Promise<T | undefined> =>
  runReservationOnlyChange(
    { reservationId: row.reservationId, storeId: row.storeId },
    async (tx) => {
      const [reservation] = await tx
        .select({
          status: reservations.status,
          depositStatus: reservations.depositStatus,
          currency: reservations.currency,
          archivedAt: reservations.archivedAt,
        })
        .from(reservations)
        .where(and(eq(reservations.id, row.reservationId), eq(reservations.storeId, row.storeId)));
      if (!reservation) return undefined;
      // Whole seconds, as MySQL stores them: rounded up, a line would follow the next one.
      const now = new Date(Math.floor(Date.now() / 1000) * 1000);
      const written = await write({
        tx,
        now,
        reservation,
        log: async (activityType, metadata, userId = null) => {
          await tx.insert(reservationActivity).values({
            id: nanoid(),
            reservationId: row.reservationId,
            userId,
            activityType,
            metadata: { paymentId: row.id, method: "online", ...metadata },
            createdAt: now,
          });
        },
      });
      await markReservation(tx, { id: row.reservationId, storeId: row.storeId });
      return written;
    },
  );

/** Minor units as an amount column holds them. */
export const storedAmount = (minor: number, currency: string): string =>
  fromStripeCents(minor, currency).toFixed(2);

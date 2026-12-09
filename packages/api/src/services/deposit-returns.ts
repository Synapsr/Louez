import { customers, db, excludeTestReservations, payments, reservations } from "@louez/db";
import type { StoreSettings } from "@louez/types";
import { depositHoldRowKind, getSettledPaymentAmount, isStripeRefundRow } from "@louez/utils";
import { and, eq, exists, inArray, isNotNull, lt, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";

import {
  DEPOSIT_RETURN_DEADLINE_DAYS_MAX,
  OVERDUE_DEPOSIT_RETURNS_PAGE_DEFAULT,
  depositReturnErrors,
  type DepositReturnFollowUp,
  type DepositReturnStatus,
  type ListOverdueDepositReturnsInput,
} from "../contracts/deposit-returns";
import { fromHundredths, hundredthsOf } from "./payment-amount";

/**
 * The follow-up of a deposit's return, read from the reservation's payments
 * as they are: nothing is stored apart, nothing is recorded, and no money
 * moves. A store that sets a deadline (`settings.depositReturnDeadlineDays`)
 * gives back what it collected within that many calendar days of the
 * return; past them, what is left to give back is overdue. Without a
 * deadline, nothing is followed.
 *
 * What is left to give back is what the dashboard's return dialog suggests:
 * the deposit received by hand held by the shared refund rule
 * (`getSettledPaymentAmount`, as `getDepositTotals` reads it), less the
 * damages recorded on the reservation, which the store takes from it. A card
 * hold is no money: an authorization still held is released, never returned,
 * and what the store captured from one is the store's to keep (a capture
 * covers damages or a loss), unless it refunds it.
 */

const DAY_MS = 86_400_000;

/** A payment row as the follow-up reads it: every row of the reservation, whatever its type. */
export interface DepositLedgerRow {
  id: string;
  type: string;
  status: string;
  /** As stored (`decimal(10,2)`). */
  amount: string;
  refundOfPaymentId: string | null;
  stripeRefundId: string | null;
  stripePaymentIntentId: string | null;
  stripeCheckoutSessionId: string | null;
  releaseOwedAt: Date | null;
  createdAt: Date;
}

/** A reservation's deposit, in hundredths of its currency. */
export interface DepositLedger {
  /** Held on the customer's card and not captured: no money was taken. */
  heldOnCard: number;
  /** Taken for the deposit, by hand or captured from a card hold, before anything was given back. */
  collected: number;
  /** Kept by the store: captured from a card hold, and the damages taken from the deposit received by hand. */
  retained: number;
  /** Given back to the customer. */
  returned: number;
  /** Still to give back. */
  remaining: number;
}

const sumOf = (rows: readonly DepositLedgerRow[]) =>
  rows.reduce((total, row) => total + hundredthsOf(row.amount), 0);

/** Completed money of one type, refunds of it taken off (`getSettledPaymentAmount`), in hundredths. */
const settledOf = (rows: readonly DepositLedgerRow[], type: string) =>
  Math.round(getSettledPaymentAmount(rows, type) * 100);

/**
 * The deposit of one reservation, from all its payment rows:
 * - `heldOnCard`: its card authorization still held (`depositHoldRowKind`
 *   `held`), which is no money;
 * - `collected`: its completed `deposit` and `deposit_capture` rows, with the
 *   Stripe refunds of them added back, as a Stripe refund is taken off the
 *   charge it gives back;
 * - `returned`: its completed `deposit_return` rows, by hand or through
 *   Stripe; one given back against a payment counts once that payment is
 *   completed;
 * - `retained`: what it keeps of its captures, and the damages taken from the
 *   deposit received by hand, up to it;
 * - `remaining`: the deposit received by hand still held, less those damages.
 */
export function depositLedger(rows: readonly DepositLedgerRow[]): DepositLedger {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const completed = rows.filter((row) => row.status === "completed");
  const taken = completed.filter(
    (row) =>
      (row.type === "deposit" || row.type === "deposit_capture") &&
      !row.refundOfPaymentId &&
      !isStripeRefundRow(row),
  );
  const returns = completed.filter((row) => {
    if (row.type !== "deposit_return") return false;
    if (isStripeRefundRow(row) || !row.refundOfPaymentId) return true;
    return byId.get(row.refundOfPaymentId)?.status === "completed";
  });
  const refundedOnline = returns.filter((row) => isStripeRefundRow(row));
  const heldByHand = Math.max(0, settledOf(rows, "deposit") - settledOf(rows, "deposit_return"));
  const damages = Math.min(Math.max(0, settledOf(rows, "damage")), heldByHand);
  return {
    heldOnCard: sumOf(rows.filter((row) => depositHoldRowKind(row) === "held")),
    collected: sumOf(taken) + sumOf(refundedOnline),
    retained: Math.max(0, settledOf(rows, "deposit_capture")) + damages,
    returned: sumOf(returns),
    remaining: heldByHand - damages,
  };
}

/**
 * When the rows last raised what is left to give back: the latest deposit
 * received, or damage or return given back again. Null when none did. Only
 * one added after the due date moves when the deposit is overdue from.
 */
function owedRaisedAt(rows: readonly DepositLedgerRow[]): Date | null {
  const byId = new Map(rows.map((row) => [row.id, row]));
  let latest: Date | null = null;
  for (const row of rows) {
    if (row.status !== "completed" || isStripeRefundRow(row)) continue;
    const original = row.refundOfPaymentId ? byId.get(row.refundOfPaymentId) : undefined;
    const raises = row.refundOfPaymentId
      ? original?.status === "completed" &&
        (original.type === "damage" || original.type === "deposit_return")
      : row.type === "deposit";
    if (raises && (!latest || row.createdAt > latest)) latest = row.createdAt;
  }
  return latest;
}

/** The store's deadline in days, or null when it keeps none (or holds a value Louez does not take). */
export function depositReturnDeadlineDays(
  settings: Pick<StoreSettings, "depositReturnDeadlineDays"> | null | undefined,
): number | null {
  const days = settings?.depositReturnDeadlineDays;
  return typeof days === "number" &&
    Number.isInteger(days) &&
    days >= 1 &&
    days <= DEPOSIT_RETURN_DEADLINE_DAYS_MAX
    ? days
    : null;
}

/** When a deposit is due back: the return, plus the deadline in calendar days. */
export const depositReturnDueAt = (returnedAt: Date, deadlineDays: number) =>
  new Date(returnedAt.getTime() + deadlineDays * DAY_MS);

/**
 * The follow-up of a returned reservation's deposit at `now`; null when its
 * payments hold no deposit at all (nothing collected, held or given back).
 * Overdue strictly after `dueAt`.
 */
export function depositReturnFollowUp(input: {
  rows: readonly DepositLedgerRow[];
  returnedAt: Date;
  deadlineDays: number;
  currency: string;
  now: Date;
}): DepositReturnFollowUp | null {
  const ledger = depositLedger(input.rows);
  if (ledger.collected === 0 && ledger.heldOnCard === 0 && ledger.returned === 0) return null;
  const dueAt = depositReturnDueAt(input.returnedAt, input.deadlineDays);
  const lateMs = input.now.getTime() - dueAt.getTime();
  const status: DepositReturnStatus =
    ledger.remaining <= 0 ? "settled" : lateMs > 0 ? "overdue" : "due";
  return {
    status,
    currency: input.currency,
    heldOnCard: fromHundredths(ledger.heldOnCard),
    collected: fromHundredths(ledger.collected),
    retained: fromHundredths(ledger.retained),
    returned: fromHundredths(ledger.returned),
    remaining: fromHundredths(Math.max(0, ledger.remaining)),
    returnedAt: input.returnedAt,
    dueAt,
    daysOverdue: status === "overdue" ? Math.ceil(lateMs / DAY_MS) : 0,
    deadlineDays: input.deadlineDays,
  };
}

// --- Reading -------------------------------------------------------------------

/** What the follow-up reads of a payment row. */
export const depositLedgerColumns = {
  id: payments.id,
  type: payments.type,
  status: payments.status,
  amount: payments.amount,
  refundOfPaymentId: payments.refundOfPaymentId,
  stripeRefundId: payments.stripeRefundId,
  stripePaymentIntentId: payments.stripePaymentIntentId,
  stripeCheckoutSessionId: payments.stripeCheckoutSessionId,
  releaseOwedAt: payments.releaseOwedAt,
  createdAt: payments.createdAt,
};

/** A deposit received by hand, in the query that keeps the reservations that may hold one. */
const received = alias(payments, "deposit_received");

/** A store whose overdue deposit returns are read. */
export interface DepositReturnStore {
  id: string;
  /** Its deadline (`depositReturnDeadlineDays`). */
  deadlineDays: number;
  /** When it last set or changed its deadline; null when never. */
  deadlineChangedAt: Date | null;
  /** Its currency, for a reservation made before reservations kept their own. */
  currency: string;
}

/** A returned reservation whose deposit is overdue. */
export interface OverdueDepositReturn {
  reservation: {
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
    firstName: string | null;
    lastName: string | null;
    companyName: string | null;
  };
  followUp: DepositReturnFollowUp;
  /**
   * Since when it is overdue as it is: its due date, or later, the store's last
   * change of its deadline, or the last payment that raised what is owed.
   */
  overdueSince: Date;
}

/**
 * The store's returned reservations whose deposit is overdue at `now`, by
 * due date then id. Read whole, then counted by `depositLedger`: the query
 * keeps only what may hold a deposit to give back (returned before the
 * deadline ran out, with a deposit received by hand), and the ledger decides.
 * `reservationIds` narrows it to those reservations.
 */
export async function listOverdueDepositReturns(
  store: DepositReturnStore,
  options: { now: Date; testReservations: boolean; reservationIds?: readonly string[] },
): Promise<OverdueDepositReturn[]> {
  if (options.reservationIds?.length === 0) return [];
  const candidates = and(
    eq(reservations.storeId, store.id),
    options.testReservations ? undefined : excludeTestReservations(),
    eq(reservations.status, "completed"),
    isNotNull(reservations.returnedAt),
    lt(reservations.returnedAt, new Date(options.now.getTime() - store.deadlineDays * DAY_MS)),
    exists(
      db
        .select({ one: sql`1` })
        .from(received)
        .where(
          and(
            eq(received.reservationId, reservations.id),
            eq(received.type, "deposit"),
            eq(received.status, "completed"),
          ),
        ),
    ),
    options.reservationIds ? inArray(reservations.id, [...options.reservationIds]) : undefined,
  ) as SQL;

  const [rows, ledgerRows] = await Promise.all([
    db
      .select({
        id: reservations.id,
        number: reservations.number,
        startDate: reservations.startDate,
        endDate: reservations.endDate,
        returnedAt: reservations.returnedAt,
        currency: reservations.currency,
        firstName: customers.firstName,
        lastName: customers.lastName,
        companyName: customers.companyName,
      })
      .from(reservations)
      .leftJoin(customers, eq(customers.id, reservations.customerId))
      .where(candidates),
    db
      .select({ reservationId: payments.reservationId, ...depositLedgerColumns })
      .from(payments)
      .innerJoin(reservations, eq(reservations.id, payments.reservationId))
      .where(candidates),
  ]);

  const rowsByReservation = new Map<string, DepositLedgerRow[]>();
  for (const { reservationId, ...row } of ledgerRows) {
    const list = rowsByReservation.get(reservationId) ?? [];
    list.push(row);
    rowsByReservation.set(reservationId, list);
  }

  const overdue: OverdueDepositReturn[] = [];
  for (const row of rows) {
    if (!row.returnedAt) continue;
    const ledger = rowsByReservation.get(row.id) ?? [];
    const followUp = depositReturnFollowUp({
      rows: ledger,
      returnedAt: row.returnedAt,
      deadlineDays: store.deadlineDays,
      currency: row.currency ?? store.currency,
      now: options.now,
    });
    if (followUp?.status !== "overdue") continue;
    const raisedAt = owedRaisedAt(ledger);
    overdue.push({
      reservation: {
        id: row.id,
        number: row.number,
        startDate: row.startDate,
        endDate: row.endDate,
        firstName: row.firstName,
        lastName: row.lastName,
        companyName: row.companyName,
      },
      followUp,
      overdueSince: new Date(
        Math.max(
          followUp.dueAt.getTime(),
          store.deadlineChangedAt?.getTime() ?? 0,
          raisedAt?.getTime() ?? 0,
        ),
      ),
    });
  }
  return overdue.sort(
    (a, b) =>
      a.followUp.dueAt.getTime() - b.followUp.dueAt.getTime() ||
      (a.reservation.id < b.reservation.id ? -1 : a.reservation.id > b.reservation.id ? 1 : 0),
  );
}

// --- The list --------------------------------------------------------------------

/** A position in the list: the due date, then the reservation's id. */
interface ListPosition {
  d: number;
  r: string;
}

const positionOf = (entry: OverdueDepositReturn): ListPosition => ({
  d: entry.followUp.dueAt.getTime(),
  r: entry.reservation.id,
});

const isAfter = (entry: OverdueDepositReturn, after: ListPosition) => {
  const { d, r } = positionOf(entry);
  return d > after.d || (d === after.d && r > after.r);
};

const encodeListCursor = (position: ListPosition) =>
  Buffer.from(JSON.stringify(position)).toString("base64url");

function decodeListCursor(raw: string): ListPosition {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    throw depositReturnErrors.invalidCursor();
  }
  const { d, r } = (parsed ?? {}) as Partial<ListPosition>;
  if (
    typeof d !== "number" ||
    !Number.isSafeInteger(d) ||
    typeof r !== "string" ||
    r.length === 0 ||
    r.length > 64
  ) {
    throw depositReturnErrors.invalidCursor();
  }
  return { d, r };
}

/**
 * A page of the store's overdue deposit returns, oldest due first, after the
 * cursor's position: an entry added or settled since never makes a page skip
 * the ones after it. A store without a deadline follows nothing: no entry.
 */
export async function pageOverdueDepositReturns(
  store: DepositReturnStore | null,
  input: ListOverdueDepositReturnsInput,
  options: { now: Date; testReservations: boolean },
) {
  const after = input.cursor ? decodeListCursor(input.cursor) : null;
  if (!store) return { deadlineDays: null, items: [], nextCursor: null };
  const overdue = await listOverdueDepositReturns(store, options);
  const rest = after ? overdue.filter((entry) => isAfter(entry, after)) : overdue;
  const limit = input.limit ?? OVERDUE_DEPOSIT_RETURNS_PAGE_DEFAULT;
  const items = rest.slice(0, limit);
  const last = items.at(-1);
  return {
    deadlineDays: store.deadlineDays,
    items,
    nextCursor: rest.length > limit && last ? encodeListCursor(positionOf(last)) : null,
  };
}

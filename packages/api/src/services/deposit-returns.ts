import {
  customers,
  db,
  excludeTestReservations,
  paymentRefundOperations,
  payments,
  reservations,
  type Database,
  type Transaction,
} from "@louez/db";
import type { StoreSettings } from "@louez/types";
import {
  currencyMinorDigits,
  depositHoldRowKind,
  getKeptForDamages,
  getLateFeesKeptFromDeposit,
  isPaymentInCurrency,
  isStripeRefundRow,
  shiftStoreDays,
} from "@louez/utils";
import { and, eq, exists, inArray, isNotNull, isNull, lt, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";

import {
  DEPOSIT_RETURN_DEADLINE_DAYS_MAX,
  OVERDUE_DEPOSIT_RETURNS_PAGE_DEFAULT,
  depositReturnErrors,
  type DepositReturnFollowUp,
  type DepositReturnStatus,
  type ListOverdueDepositReturnsInput,
} from "../contracts/deposit-returns";
import {
  depositBalance,
  type DepositBalanceHundredths,
  fromHundredths,
  hundredthsOf,
} from "./payment-amount";

/**
 * The follow-up of a deposit's return, read from the reservation's payments
 * as they are: nothing is stored apart, nothing is recorded, and no money
 * moves. A store that sets a deadline (`settings.depositReturnDeadlineDays`)
 * gives back what it collected within that many calendar days of the
 * return, in its time zone; past them, what is left to give back is overdue.
 * Without a deadline, nothing is followed.
 *
 * Its money is the deposit's balance (`depositBalance`, the ceiling of a
 * deposit return): what was collected, by hand or by capturing a card hold,
 * what was given back, and what is still held. Of what is held, the store
 * keeps the damages recorded on the reservation and the late fees kept from it; the rest is left to give
 * back. A card hold still held is no money: it is released, never returned.
 */

const DAY_MS = 86_400_000;

/** A payment row as the follow-up reads it: every row of the reservation, whatever its type. */
export interface DepositLedgerRow {
  id: string;
  type: string;
  status: string;
  /** As stored (`decimal(10,2)`). */
  amount: string;
  /** With `currency`, tells a Stripe payment, whose currency is its own. */
  method: string;
  currency: string | null;
  refundOfPaymentId: string | null;
  /** On a late fee kept from the deposit: what it is kept from. */
  retainedFromPaymentId: string | null;
  /** On a capture that took late fees too: the rest of it, kept for damages. */
  keptAmount: string | null;
  stripeRefundId: string | null;
  stripePaymentIntentId: string | null;
  stripeCheckoutSessionId: string | null;
  releaseOwedAt: Date | null;
  createdAt: Date;
}

/**
 * What a write may still give back of a reservation's deposit, read under the
 * reservation's lock: its `depositBalance`, less the late fees kept from it, with the
 * online refunds of it already asked and not recorded yet (`requested`, `unresolved`)
 * counted as given back. The one
 * ceiling of both ways a deposit goes back, by hand (`recordDepositReturn`) and through
 * Stripe (apps/web lib/reservations/stripe-refund.ts): a return recorded by hand names
 * no payment, so neither sees the other in its own rows.
 */
export async function readDepositBalance(
  executor: Pick<Database | Transaction, "select">,
  reservation: { readonly id: string; readonly currency: string },
): Promise<DepositBalanceHundredths> {
  const { id, currency } = reservation;
  const rows = await executor
    .select({
      id: payments.id,
      type: payments.type,
      status: payments.status,
      amount: payments.amount,
      method: payments.method,
      currency: payments.currency,
      refundOfPaymentId: payments.refundOfPaymentId,
      retainedFromPaymentId: payments.retainedFromPaymentId,
      keptAmount: payments.keptAmount,
      stripeRefundId: payments.stripeRefundId,
      stripePaymentIntentId: payments.stripePaymentIntentId,
      stripeCheckoutSessionId: payments.stripeCheckoutSessionId,
    })
    .from(payments)
    .where(eq(payments.reservationId, id));
  const held = depositBalance(rows, currency);
  const kept = Math.round(getLateFeesKeptFromDeposit(rows, currency) * 100);
  const balance = { ...held, returnable: Math.max(0, held.returnable - kept) };

  const asked = await readAskedRefunds(executor, rows, currency);
  const askedHundredths = [...asked.values()].reduce((sum, amount) => sum + amount, 0);
  return {
    collected: balance.collected,
    returned: balance.returned + askedHundredths,
    returnable: Math.max(0, balance.returnable - askedHundredths),
  };
}

/** Hundredths of a deposit payment a late fee may still be kept from. */
export interface DepositSource {
  paymentId: string;
  available: number;
}

/**
 * What each deposit received and each capture still holds of its own, in hundredths of
 * `currency`: its amount, which its Stripe refunds already come off, less the late fees
 * kept from it, what the store said it kept of it for damages and `asked`, its refunds
 * asked and not made yet. The money received by hand first, then the captures, which
 * have an invoice of their own; the largest first among each. What no payment is named
 * for, the damages recorded and the deposit given back by hand, comes off their total
 * alone (`readDepositToKeepFrom`).
 */
export function depositSources(
  rows: readonly DepositLedgerRow[],
  currency: string,
  asked: ReadonlyMap<string, number> = new Map(),
): DepositSource[] {
  return rows
    .filter(
      (row) =>
        (row.type === "deposit" || row.type === "deposit_capture") &&
        row.status === "completed" &&
        !row.refundOfPaymentId &&
        !isStripeRefundRow(row) &&
        isPaymentInCurrency(row, currency),
    )
    .map((row) => {
      const kept = rows
        .filter((fee) => fee.retainedFromPaymentId === row.id && fee.status === "completed")
        .reduce((sum, fee) => sum + hundredthsOf(fee.amount), 0);
      // Given back against this payment itself; a Stripe refund already came off it.
      const returned = rows
        .filter(
          (refund) =>
            refund.refundOfPaymentId === row.id &&
            refund.status === "completed" &&
            !isStripeRefundRow(refund),
        )
        .reduce((sum, refund) => sum + hundredthsOf(refund.amount), 0);
      const left = hundredthsOf(row.amount) - kept - returned - (asked.get(row.id) ?? 0);
      const damages = Math.min(hundredthsOf(row.keptAmount ?? "0"), Math.max(0, left));
      return { paymentId: row.id, type: row.type, available: left - damages };
    })
    .filter((source) => source.available > 0)
    .sort(
      (a, b) =>
        Number(a.type === "deposit_capture") - Number(b.type === "deposit_capture") ||
        b.available - a.available ||
        (a.paymentId < b.paymentId ? -1 : 1),
    )
    .map(({ paymentId, available }) => ({ paymentId, available }));
}

/**
 * `amount` taken from the sources, in hundredths, none below what it holds: from the
 * first that holds it all, else from each in turn. Null when they do not hold it.
 */
export function takeFromDeposit(
  amount: number,
  sources: readonly DepositSource[],
): Array<{ paymentId: string; amount: number }> | null {
  const whole = sources.find((source) => source.available >= amount);
  if (whole) return [{ paymentId: whole.paymentId, amount }];
  let left = amount;
  const taken = sources.flatMap(({ paymentId, available }) => {
    const part = Math.min(left, available);
    left -= part;
    return part > 0 ? [{ paymentId, amount: part }] : [];
  });
  return left === 0 ? taken : null;
}

/**
 * What a late fee may still be kept from, read under the reservation's lock, in
 * hundredths of its `currency`: `available`, the deposit held less all the store keeps
 * or gave back of it already, and the payments that hold it (`depositSources`).
 */
export async function readDepositToKeepFrom(
  executor: Pick<Database | Transaction, "select">,
  reservation: { readonly id: string; readonly currency: string },
): Promise<{ available: number; sources: DepositSource[] }> {
  const { id, currency } = reservation;
  const rows = await executor
    .select(depositLedgerColumns)
    .from(payments)
    .where(eq(payments.reservationId, id));
  const asked = await readAskedRefunds(executor, rows, currency);
  const inFlight = [...asked.values()].reduce((sum, amount) => sum + amount, 0);
  return {
    available: Math.max(0, depositLedger(rows, currency).remaining - inFlight),
    sources: depositSources(rows, currency, asked),
  };
}

/**
 * The online refunds of a reservation's deposit payments asked and not recorded yet
 * (`requested`, `unresolved`), by payment, in hundredths of `currency`. Reached through
 * those payments, by the table's index on the payment.
 */
async function readAskedRefunds(
  executor: Pick<Database | Transaction, "select">,
  rows: ReadonlyArray<Pick<DepositLedgerRow, "id" | "type">>,
  currency: string,
): Promise<Map<string, number>> {
  const asked = new Map<string, number>();
  const depositPaymentIds = rows.flatMap((row) =>
    row.type === "deposit" || row.type === "deposit_capture" ? [row.id] : [],
  );
  if (depositPaymentIds.length === 0) return asked;
  const o = paymentRefundOperations;
  const operations = await executor
    .select({ paymentId: o.paymentId, amountMinor: o.amountMinor })
    .from(o)
    .where(
      and(
        inArray(o.paymentId, depositPaymentIds),
        inArray(o.status, ["requested", "unresolved"]),
        eq(o.currency, currency.toUpperCase()),
      ),
    );
  const unit = currencyMinorDigits(currency) === 0 ? 100 : 1;
  for (const { paymentId, amountMinor } of operations) {
    asked.set(paymentId, (asked.get(paymentId) ?? 0) + amountMinor * unit);
  }
  return asked;
}

/** A reservation's deposit, in hundredths of its currency. */
export interface DepositLedger {
  /** Held on the customer's card and not captured: no money was taken. */
  heldOnCard: number;
  /** Taken for the deposit, by hand or captured from a card hold, before anything was given back. */
  collected: number;
  /** Kept by the store, for damages and for late fees, up to what is held. */
  retained: number;
  /** Given back to the customer. */
  returned: number;
  /** Still to give back. */
  remaining: number;
}

/**
 * The deposit of one reservation, from all its payment rows, in its
 * `currency` (a payment in another currency counts for nothing):
 * - `heldOnCard`: its card authorization still held (`depositHoldRowKind`
 *   `held`), which is no money;
 * - `collected`, `returned`: as `depositBalance` counts them;
 * - `retained`: what the store keeps for damages (`getKeptForDamages`: the
 *   damages recorded, or the part of a capture it said it kept) and the late
 *   fees kept from it (`getLateFeesKeptFromDeposit`; one paid apart is not),
 *   which it takes from the deposit still held, up to it;
 * - `remaining`: the deposit still held, less what it keeps.
 * What was collected is kept, given back or left to give back.
 */
export function depositLedger(rows: readonly DepositLedgerRow[], currency: string): DepositLedger {
  const balance = depositBalance(rows, currency);
  const damages = getKeptForDamages(rows, currency);
  const lateFees = getLateFeesKeptFromDeposit(rows, currency);
  const retained = Math.min(
    Math.round(damages * 100) + Math.round(lateFees * 100),
    balance.returnable,
  );
  return {
    heldOnCard: rows
      .filter((row) => depositHoldRowKind(row) === "held" && isPaymentInCurrency(row, currency))
      .reduce((total, row) => total + hundredthsOf(row.amount), 0),
    collected: balance.collected,
    retained,
    returned: balance.returned,
    remaining: balance.returnable - retained,
  };
}

/**
 * When the rows last raised what is left to give back: the latest deposit
 * received or captured, or damage or return given back again. Null when
 * none did. Only one added after the due date moves when the deposit is
 * overdue from.
 */
function owedRaisedAt(rows: readonly DepositLedgerRow[], currency: string): Date | null {
  const byId = new Map(rows.map((row) => [row.id, row]));
  let latest: Date | null = null;
  for (const row of rows) {
    if (row.status !== "completed" || isStripeRefundRow(row)) continue;
    const original = row.refundOfPaymentId ? byId.get(row.refundOfPaymentId) : undefined;
    const raises = row.refundOfPaymentId
      ? original?.status === "completed" &&
        (original.type === "damage" || original.type === "deposit_return") &&
        isPaymentInCurrency(original, currency)
      : (row.type === "deposit" || row.type === "deposit_capture") &&
        isPaymentInCurrency(row, currency);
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

/** A store's deposit return deadline: its calendar days, and the time zone they are counted in. */
export interface DepositReturnDeadline {
  days: number;
  /** The store's (`settings.timezone`); null counts in UTC. */
  timezone: string | null;
}

/** The store's deadline and its time zone, or null when it keeps none. */
export function depositReturnDeadlineOf(
  settings: Pick<StoreSettings, "depositReturnDeadlineDays" | "timezone"> | null | undefined,
): DepositReturnDeadline | null {
  const days = depositReturnDeadlineDays(settings);
  return days === null ? null : { days, timezone: settings?.timezone ?? null };
}

/** A time zone Intl knows, or UTC. */
function zoneOf(timezone: string | null | undefined): string {
  if (!timezone) return "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
    return timezone;
  } catch {
    return "UTC";
  }
}

/**
 * When a deposit is due back: the return, plus the deadline in calendar days
 * of the store's time zone, at the same time of day there (a day across a
 * change of clocks lasts 23 or 25 hours).
 */
export const depositReturnDueAt = (
  returnedAt: Date,
  deadlineDays: number,
  timezone: string | null | undefined,
) => shiftStoreDays(returnedAt, deadlineDays, zoneOf(timezone));

/**
 * The follow-up of a returned reservation's deposit at `now`; null when its
 * payments hold no deposit at all (nothing collected, held or given back).
 * Overdue strictly after `dueAt`.
 */
export function depositReturnFollowUp(input: {
  rows: readonly DepositLedgerRow[];
  returnedAt: Date;
  deadline: DepositReturnDeadline;
  currency: string;
  now: Date;
}): DepositReturnFollowUp | null {
  const ledger = depositLedger(input.rows, input.currency);
  if (ledger.collected === 0 && ledger.heldOnCard === 0 && ledger.returned === 0) return null;
  const dueAt = depositReturnDueAt(input.returnedAt, input.deadline.days, input.deadline.timezone);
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
    deadlineDays: input.deadline.days,
  };
}

// --- Reading -------------------------------------------------------------------

/** What the follow-up reads of a payment row. */
export const depositLedgerColumns = {
  id: payments.id,
  type: payments.type,
  status: payments.status,
  amount: payments.amount,
  method: payments.method,
  currency: payments.currency,
  refundOfPaymentId: payments.refundOfPaymentId,
  retainedFromPaymentId: payments.retainedFromPaymentId,
  keptAmount: payments.keptAmount,
  stripeRefundId: payments.stripeRefundId,
  stripePaymentIntentId: payments.stripePaymentIntentId,
  stripeCheckoutSessionId: payments.stripeCheckoutSessionId,
  releaseOwedAt: payments.releaseOwedAt,
  createdAt: payments.createdAt,
};

/** Money taken for a deposit, in the query that keeps the reservations that may hold one. */
const taken = alias(payments, "deposit_taken");

/** A store whose overdue deposit returns are read. */
export interface DepositReturnStore {
  id: string;
  deadline: DepositReturnDeadline;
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
 * due date then id; never a test reservation, which nobody owes anything,
 * nor an archived one, which the archive took as settled.
 * Read whole, then counted by `depositLedger`: the query keeps only what may
 * hold a deposit to give back (returned before the deadline ran out, a day
 * of margin for a change of clocks, with a deposit received or captured),
 * and the ledger decides. `reservationIds` narrows it to those reservations.
 */
export async function listOverdueDepositReturns(
  store: DepositReturnStore,
  options: { now: Date; reservationIds?: readonly string[] },
): Promise<OverdueDepositReturn[]> {
  if (options.reservationIds?.length === 0) return [];
  const candidates = and(
    eq(reservations.storeId, store.id),
    excludeTestReservations(),
    eq(reservations.status, "completed"),
    // The archive takes only a reservation whose money is settled, and keeps it as it
    // is: it stays out of what needs a look, as out of the store's planning.
    isNull(reservations.archivedAt),
    isNotNull(reservations.returnedAt),
    lt(
      reservations.returnedAt,
      new Date(options.now.getTime() - (store.deadline.days - 1) * DAY_MS),
    ),
    exists(
      db
        .select({ one: sql`1` })
        .from(taken)
        .where(
          and(
            eq(taken.reservationId, reservations.id),
            inArray(taken.type, ["deposit", "deposit_capture"]),
            eq(taken.status, "completed"),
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
    const currency = row.currency ?? store.currency;
    const followUp = depositReturnFollowUp({
      rows: ledger,
      returnedAt: row.returnedAt,
      deadline: store.deadline,
      currency,
      now: options.now,
    });
    if (followUp?.status !== "overdue") continue;
    const raisedAt = owedRaisedAt(ledger, currency);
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
  options: { now: Date },
) {
  const after = input.cursor ? decodeListCursor(input.cursor) : null;
  if (!store) return { deadlineDays: null, items: [], nextCursor: null };
  const overdue = await listOverdueDepositReturns(store, options);
  const rest = after ? overdue.filter((entry) => isAfter(entry, after)) : overdue;
  const limit = input.limit ?? OVERDUE_DEPOSIT_RETURNS_PAGE_DEFAULT;
  const items = rest.slice(0, limit);
  const last = items.at(-1);
  return {
    deadlineDays: store.deadline.days,
    items,
    nextCursor: rest.length > limit && last ? encodeListCursor(positionOf(last)) : null,
  };
}

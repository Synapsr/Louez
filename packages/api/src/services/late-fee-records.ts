import {
  db,
  isReservationChangeBusyError,
  paymentRequests,
  reservationActivity,
  reservationLateFees,
  reservations,
  runReservationOnlyChange,
  type Transaction,
} from "@louez/db";
import {
  getLateFeeBalance,
  getLateFeesReserved,
  normalizeCurrency,
  storePromotionTimezone,
} from "@louez/utils";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  lateFeeErrors,
  type LateFee,
  type LateFeeCharge,
  type LateFeePreview,
  type PreviewLateFeeInput,
  type UpdateLateFeeInput,
} from "../contracts/late-fees";
import { reservationErrors } from "../contracts/reservations";
import type { Transport } from "../platform/actor";
import { raiseConfirmation, type ConfirmationRefusal } from "../platform/confirmation";
import type { ApiEventStore, ApiPorts } from "../platform/ports";
import {
  decideLateFee,
  lateFeeAmountRefusal,
  quoteLateFee,
  shareLateFee,
  type LateFeeDecision,
  type LateFeeLine,
  type LateFeeQuote,
  type LateFeeRefusal,
  type LateFeeRequest,
} from "./late-fee";
import { readLateFeesBilled } from "./late-fee-invoices";
import { billedAboveOwed } from "./late-fee-rates";
import { fromHundredths, hundredthsOf } from "./payment-amount";
import { loadPricingCatalog } from "./pricing-catalog";
import { enqueueCheckoutSessionsExpiry } from "./rental-sessions";
import { ACTIVE_RETURNS, outstandingOf } from "./returned-stock";

/**
 * The late fees of a reservation (`reservation_late_fees`): read, computed by
 * its rule (`late-fee.ts`) and written with the return that causes them, under
 * that return's locks and with its time, so a return and its fee are one
 * write. The store changes or cancels them afterwards (`updateLateFee`).
 *
 * A fee is owed apart from the reservation's total, which it never changes,
 * and nothing collects it by itself: the store records a payment, sends a
 * link or keeps it from the deposit.
 */

type Reader = Pick<typeof db, "query" | "select">;

async function readRow(executor: Reader, storeId: string, id: string) {
  return executor.query.reservations.findFirst({
    where: and(eq(reservations.id, id), eq(reservations.storeId, storeId)),
    columns: {
      id: true,
      number: true,
      status: true,
      startDate: true,
      endDate: true,
      pickupDayUnbilled: true,
      pricingTimezone: true,
      lateFeeRule: true,
      taxDisplayMode: true,
      subtotalAmount: true,
      discountAmount: true,
      currency: true,
      archivedAt: true,
    },
    with: {
      store: { columns: { settings: true } },
      items: {
        columns: {
          id: true,
          productId: true,
          isCustomItem: true,
          quantity: true,
          totalPrice: true,
          taxRate: true,
          taxAmount: true,
          totalExclTax: true,
          taxExempt: true,
          pricingBreakdown: true,
        },
        with: {
          product: { columns: { stockKind: true } },
          assignedUnits: { columns: { productUnitId: true } },
          returns: ACTIVE_RETURNS,
        },
        orderBy: (item, { asc: ascending }) => [ascending(item.createdAt), ascending(item.id)],
      },
      lateFees: {
        where: isNull(reservationLateFees.cancelledAt),
        orderBy: [asc(reservationLateFees.returnedAt), asc(reservationLateFees.id)],
      },
      payments: {
        columns: {
          id: true,
          type: true,
          status: true,
          amount: true,
          method: true,
          currency: true,
          refundOfPaymentId: true,
          stripeRefundId: true,
          stripePaymentIntentId: true,
          stripeCheckoutSessionId: true,
          // What a capture under way takes of them (apps/web deposit-hold-writes.ts).
          lateFeeReserved: true,
          lateFeeReservedUntil: true,
        },
      },
    },
  });
}

/** A reservation as its late fees read it. */
export type LateFeeReservation = NonNullable<Awaited<ReturnType<typeof readRow>>> & {
  currency: string;
};

/** The reservation with its lines, its standing fees and its payments; null when it is not the store's. */
export async function readLateFeeReservation(
  executor: Reader,
  storeId: string,
  id: string,
): Promise<LateFeeReservation | null> {
  const row = await readRow(executor, storeId, id);
  if (!row) return null;
  return {
    ...row,
    // As the payment writers read it: the reservation's, else the store's.
    currency: normalizeCurrency(row.currency, normalizeCurrency(row.store.settings?.currency)),
  };
}

type Item = LateFeeReservation["items"][number];

/** A line that comes back in part: a returnable product's. */
export const isReturnableLine = (item: {
  isCustomItem: boolean;
  productId: string | null;
  product: { stockKind: string } | null;
}) => !item.isCustomItem && item.productId !== null && item.product?.stockKind === "returnable";

/**
 * A line that never comes back in part (a custom or an untracked item): it comes back
 * with the last returnable one. A consumable and the insurance never come back.
 */
const comesWithTheLast = (item: Item) =>
  !isReturnableLine(item) && item.product?.stockKind !== "consumable" && item.taxExempt !== true;

const lineOf = (item: Item, returning: number): LateFeeLine => ({
  id: item.id,
  productId: item.productId,
  quantity: item.quantity,
  returning,
  totalPrice: item.totalPrice,
  taxRate: item.taxRate,
  taxAmount: item.taxAmount,
  totalExclTax: item.totalExclTax,
  taxExempt: item.taxExempt,
  pricingBreakdown: item.pricingBreakdown,
});

/**
 * What a return brings back: `returning`, how many of each line, or everything
 * still out without it. The lines that never come back in part come with the
 * return that leaves nothing returnable out (`comesWithTheLast`), whether it is a
 * partial one or the return of the reservation, and are charged with it, once:
 * nothing is left for a later one. Undoing any return puts them out again
 * (`undoneLateFees`).
 */
function linesComingBack(
  items: readonly Item[],
  returning?: ReadonlyMap<string, number>,
): LateFeeLine[] {
  const returnable = items.filter(isReturnableLine).map((item) => {
    const out = outstandingOf(item).quantity;
    return { item, out, back: returning ? Math.min(returning.get(item.id) ?? 0, out) : out };
  });
  const lines = returnable.flatMap(({ item, back }) => (back > 0 ? [lineOf(item, back)] : []));
  // They came back with the last returnable item, when one already did.
  if (returnable.length > 0 && lines.length === 0) return [];
  if (returnable.some(({ out, back }) => back < out)) return lines;
  return [...lines, ...items.filter(comesWithTheLast).map((item) => lineOf(item, item.quantity))];
}

/**
 * What a return recorded at `returnedAt` costs; null when the reservation has
 * no rule. `returning`, how many of each line come back; everything still out
 * without it.
 */
export async function quoteReturnLateFee(
  executor: Reader,
  storeId: string,
  reservation: LateFeeReservation,
  options: { returnedAt: Date; returning?: ReadonlyMap<string, number> },
): Promise<LateFeeQuote | null> {
  const rule = reservation.lateFeeRule;
  if (!rule) return null;
  const { returnedAt, returning } = options;
  const settings = reservation.store.settings;
  // Its days are counted in the time zone it was priced in, whatever the store's is now.
  const timezone = reservation.pricingTimezone ?? settings?.timezone;
  const lines = linesComingBack(reservation.items, returning);
  // The catalogue prices a late return only: nothing is read for one in time.
  const catalog = await loadPricingCatalog(executor, {
    storeId,
    productIds:
      returnedAt > reservation.endDate
        ? lines.flatMap((line) => (line.productId ? [line.productId] : []))
        : [],
    timezone,
    promotionTimezone: storePromotionTimezone(settings?.timezone),
    durationRounding: settings?.durationRounding,
  });
  return quoteLateFee({
    rule,
    rental: reservation,
    currency: reservation.currency,
    settings: { ...settings, timezone },
    lines,
    catalog,
    returnedAt,
    counted: reservation.lateFees,
  });
}

/** The refusal of an amount, as its caller reads it. */
function refusalError(
  refusal: LateFeeRefusal,
  reservation: Pick<LateFeeReservation, "currency" | "lateFeeRule">,
): Error {
  switch (refusal.code) {
    case "not_late":
      return lateFeeErrors.notApplicable("not_late");
    case "reason_required":
      return lateFeeErrors.reasonRequired({
        computed: refusal.computed,
        currency: reservation.currency,
      });
    case "above_cap":
      return lateFeeErrors.aboveCap({
        maxAmount: refusal.maxAmount,
        cap: reservation.lateFeeRule?.cap ?? null,
        currency: reservation.currency,
      });
    case "too_precise":
    case "currency_unsupported":
      return lateFeeErrors.amountInvalid(reservation.currency);
  }
}

/** A return's fee, computed and decided, to preview and then write. */
export interface ReturnLateFee {
  reservation: LateFeeReservation;
  quote: LateFeeQuote;
  decision: Extract<LateFeeDecision, { ok: true }>;
}

/**
 * The fee of a return about to be recorded, under its locks: what the
 * reservation's rule gives, or what the store asked instead. Null when the
 * reservation has no rule and nothing was asked. Throws the refusal, before
 * anything is written.
 */
export async function decideReturnLateFee(
  tx: Transaction,
  storeId: string,
  id: string,
  options: {
    returnedAt: Date;
    returning?: ReadonlyMap<string, number>;
    request: LateFeeRequest | undefined;
  },
): Promise<ReturnLateFee | null> {
  const reservation = await readLateFeeReservation(tx, storeId, id);
  if (!reservation) throw reservationErrors.notFound(id);
  const { request } = options;
  const quote = await quoteReturnLateFee(tx, storeId, reservation, options);
  if (!quote) {
    // An amount of zero asks nothing of a reservation without a rule.
    if (!request || ("amount" in request && hundredthsOf(request.amount) === 0)) return null;
    throw lateFeeErrors.notApplicable("no_rule");
  }
  const decision = decideLateFee(quote, request, reservation.currency);
  if (!decision.ok) throw refusalError(decision.refusal, reservation);
  return { reservation, quote, decision };
}

/** What a return charged, for its answer. */
export const lateFeeChargeOf = (fee: ReturnLateFee | null): LateFeeCharge | null =>
  fee && {
    outcome: fee.decision.outcome,
    computed: fee.quote.computedAmount,
    amount: fee.decision.amount,
    currency: fee.reservation.currency,
  };

/** A return's fee as its confirmation shows and binds it. */
export interface LateFeeConfirmation {
  outcome: "applied" | "waived" | "suggested";
  amount: string;
  currency: string;
  reason: string | null;
}

/**
 * What a confirmation shows and binds of a return's fee; null when nothing is
 * charged nor cancelled. An amount the rule gives changes with the time: one
 * that moved since the preview asks again. One the store gave does not, so
 * the rule's own is left out then.
 */
export function lateFeeConfirmationOf(fee: ReturnLateFee | null): LateFeeConfirmation | null {
  if (!fee || fee.decision.outcome === "none") return null;
  const { outcome, amount, reason } = fee.decision;
  return {
    outcome,
    amount: outcome === "suggested" ? fee.quote.computedAmount : amount,
    currency: fee.reservation.currency,
    reason,
  };
}

/** The fee in a preview's sentence. */
export function describeLateFee(fee: LateFeeConfirmation | null): string | null {
  if (!fee) return null;
  const amount = `${fee.amount} ${fee.currency}`;
  switch (fee.outcome) {
    case "applied":
      return `The return is late: ${amount} of late fees are added to what the customer owes, apart from the total. Nothing is collected by itself.`;
    case "waived":
      return `The return is late and its late fee is cancelled${fee.reason ? ` (${fee.reason})` : ""}: the customer owes nothing for it.`;
    case "suggested":
      return `The return is late, but its due date is seven days old or more: the late fee of ${amount} is noted, not charged. Send lateFee to charge one.`;
  }
}

/** Who acts, on the history line, as a status change names it. */
const activityActor = (transport: Transport) =>
  transport === "rpc" ? "store_user" : transport === "mcp" ? "mcp" : "api";

/**
 * Writes a return's fee in the return's own transaction: a row per late line,
 * or one for the whole return, and a history line when something is owed or
 * was cancelled. `returnIds`: the partial return each line comes back with, the
 * action's first for a line that comes with the last one; without it, the return
 * closes the reservation.
 */
export async function writeReturnLateFee(
  tx: Transaction,
  caller: { storeId: string; userId: string | null; transport: Transport },
  fee: ReturnLateFee | null,
  returnIds?: ReadonlyMap<string, string>,
): Promise<void> {
  if (!fee || fee.decision.rows.length === 0) return;
  const { reservation, quote, decision } = fee;
  const waived = decision.outcome === "waived";
  const [firstReturn = null] = returnIds?.values() ?? [];
  await tx.insert(reservationLateFees).values(
    decision.rows.map((row) => ({
      id: nanoid(),
      storeId: caller.storeId,
      reservationId: reservation.id,
      returnId: (row.reservationItemId && returnIds?.get(row.reservationItemId)) || firstReturn,
      reservationItemId: row.reservationItemId,
      quantity: row.quantity,
      taxRate: row.taxRate,
      dueAt: quote.dueAt,
      returnedAt: quote.returnedAt,
      computedAmount: row.computedAmount,
      amount: row.amount,
      suggested: decision.outcome === "suggested",
      waivedAt: waived ? quote.returnedAt : null,
      waiveReason: decision.reason,
    })),
  );
  if (decision.outcome === "suggested") return;
  await tx.insert(reservationActivity).values({
    id: nanoid(),
    reservationId: reservation.id,
    userId: caller.userId,
    activityType: waived ? "late_fee_waived" : "late_fee_applied",
    metadata: {
      actor: activityActor(caller.transport),
      amount: decision.amount,
      computed: quote.computedAmount,
      currency: reservation.currency,
      dueAt: quote.dueAt.toISOString(),
      returnedAt: quote.returnedAt.toISOString(),
      lateMinutes: quote.lateMinutes,
      ...(decision.reason ? { reason: decision.reason } : {}),
    },
    // Whole seconds, as the return's own line: it reads after it.
    createdAt: quote.returnedAt,
  });
}

/**
 * Closes the payment links of the reservation's late fees that are still
 * open, and expires their Checkout Sessions, under the reservation's lock:
 * what they ask is no longer what is owed. Returns the outbox rows to
 * dispatch once committed.
 */
export async function closeLateFeeRequests(
  tx: Transaction,
  storeId: string,
  reservationId: string,
): Promise<string[]> {
  await tx
    .update(paymentRequests)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(paymentRequests.storeId, storeId),
        eq(paymentRequests.reservationId, reservationId),
        eq(paymentRequests.type, "late_fee"),
        eq(paymentRequests.status, "pending"),
      ),
    );
  return enqueueCheckoutSessionsExpiry(tx, storeId, reservationId, "late_fee");
}

/** A standing fee, as undoing a return reads it. */
type StandingLateFee = Pick<
  typeof reservationLateFees.$inferSelect,
  "id" | "returnId" | "reservationItemId" | "amount" | "cancelledAt"
>;

/** What undoing a partial return does to the fees: those that count for nothing any more, and those it hands over. */
export interface UndoneLateFees {
  cancelled: StandingLateFee[];
  handedOver: StandingLateFee[];
}

/**
 * The fees undoing a partial return undoes. Its own lines', and those of the
 * lines that came with the last return (`linesComingBack`): something is out
 * again, and so are they. With an amount per day, the action's one fee passes to
 * another of its returns that still stands, `standingReturnId`, if any.
 */
export function undoneLateFees(
  fees: readonly StandingLateFee[],
  undone: {
    returnId: string;
    standingReturnId: string | null;
    returnableLineIds: ReadonlySet<string>;
  },
): UndoneLateFees {
  const standing = fees.filter((fee) => fee.cancelledAt === null);
  const perDay = standing.filter(
    (fee) => fee.returnId === undone.returnId && fee.reservationItemId === null,
  );
  const byLine = standing.filter(
    (fee) =>
      fee.reservationItemId !== null &&
      (fee.returnId === undone.returnId || !undone.returnableLineIds.has(fee.reservationItemId)),
  );
  return undone.standingReturnId
    ? { cancelled: byLine, handedOver: perDay }
    : { cancelled: [...byLine, ...perDay], handedOver: [] };
}

/**
 * Refuses to undo a return when it would leave less owed than the customer paid
 * (`lateFeesHeld`), or than an invoice bills at a tax rate: that payment is refunded
 * first, with its credit note once it is invoiced.
 */
export async function refusePaidLateFees(
  tx: Transaction,
  storeId: string,
  id: string,
  undone: UndoneLateFees,
): Promise<void> {
  if (undone.cancelled.every((fee) => hundredthsOf(fee.amount) === 0)) return;
  const reservation = await readLateFeeReservation(tx, storeId, id);
  if (!reservation) throw reservationErrors.notFound(id);
  const { currency, lateFees: standing } = reservation;
  const left = standing.filter((fee) => !undone.cancelled.some((gone) => gone.id === fee.id));
  const held = lateFeesHeld(reservation);
  const billed = await readLateFeesBilled(tx, id);
  if (totalOf(left) < held || billedAboveOwed(standing, left, billed)) {
    throw lateFeeErrors.belowPaid({ paid: fromHundredths(held), currency });
  }
}

/**
 * Undoes the fees of a partial return undone (`undoneLateFees`), in its
 * transaction, once `refusePaidLateFees` let them go: what comes back later is
 * charged for the whole time it was out. Returns the outbox rows to dispatch.
 */
export async function cancelReturnLateFee(
  tx: Transaction,
  input: {
    storeId: string;
    reservationId: string;
    undone: UndoneLateFees;
    standingReturnId: string | null;
    cancelledAt: Date;
  },
): Promise<string[]> {
  const { undone, cancelledAt } = input;
  const idsOf = (fees: readonly StandingLateFee[]) => fees.map((fee) => fee.id);
  if (undone.handedOver.length > 0) {
    await tx
      .update(reservationLateFees)
      .set({ returnId: input.standingReturnId, updatedAt: cancelledAt })
      .where(inArray(reservationLateFees.id, idsOf(undone.handedOver)));
  }
  if (undone.cancelled.length === 0) return [];
  await tx
    .update(reservationLateFees)
    .set({ cancelledAt, updatedAt: cancelledAt })
    .where(inArray(reservationLateFees.id, idsOf(undone.cancelled)));
  return closeLateFeeRequests(tx, input.storeId, input.reservationId);
}

// --- After the return ----------------------------------------------------------

export interface LateFeeCaller {
  storeId: string;
  userId: string | null;
  transport: Transport;
  store: ApiEventStore;
  ports: Pick<ApiPorts, "afterCommit" | "dispatchEffects">;
}

/** What changing a reservation's late fees will do, for its confirmation. */
export interface UpdateLateFeePreview {
  summary: string;
  reservation: { id: string; number: string };
  previous: string;
  amount: string;
  currency: string;
  reason: string | null;
  /** The fees as read, never shown: one added or changed since voids the token. */
  feesHash: string;
}

export type LateFeeConfirmStep = (
  preview: UpdateLateFeePreview,
  tx: Transaction,
) => Promise<ConfirmationRefusal | null>;

/** An amount read through a relation loses its trailing zeros ("320" for "320.00"). */
const decimalOf = (amount: string) => fromHundredths(hundredthsOf(amount));

const totalOf = (fees: ReadonlyArray<{ amount: string }>) =>
  fees.reduce((sum, fee) => sum + hundredthsOf(fee.amount), 0);

/**
 * What the late fees are never brought under, by any write, in hundredths: what the
 * customer paid of them, refunds taken off, and what a capture under way takes.
 */
const lateFeesHeld = (reservation: LateFeeReservation) =>
  Math.round(getLateFeeBalance(reservation, reservation.currency).paid * 100) +
  Math.round(getLateFeesReserved(reservation.payments) * 100);

/**
 * Sets what a reservation owes for its late returns, or cancels it, after
 * they were recorded: the new total is shared over its fees by what the rule
 * gave each, no tax rate under what an invoice already bills there. Refused for
 * a reservation whose returns had none, archived or cancelled, above the rule's
 * cap, below what the customer already paid or a capture under way takes, and
 * for nothing without saying why.
 */
export async function updateLateFee(
  caller: LateFeeCaller,
  input: UpdateLateFeeInput,
  options: { confirm?: LateFeeConfirmStep } = {},
) {
  const { storeId } = caller;
  const { id, lateFee } = input;
  type Outcome =
    | { kind: "confirm"; refusal: ConfirmationRefusal }
    | {
        kind: "done";
        effectIds: string[];
        answer: {
          id: string;
          number: string;
          currency: string;
          previous: string;
          amount: string;
          changed: boolean;
        };
      };
  let outcome: Outcome;
  try {
    outcome = await runReservationOnlyChange({ reservationId: id, storeId }, async (tx) => {
      const reservation = await readLateFeeReservation(tx, storeId, id);
      if (!reservation) throw reservationErrors.notFound(id);
      const { currency, lateFees: fees, lateFeeRule: rule } = reservation;
      if (reservation.archivedAt) throw lateFeeErrors.reservationArchived(id);
      if (reservation.status === "cancelled") throw lateFeeErrors.notApplicable("cancelled");
      if (!rule) throw lateFeeErrors.notApplicable("no_rule");
      if (fees.length === 0) throw lateFeeErrors.notApplicable("no_fee");

      const asked = "waive" in lateFee ? "0.00" : fromHundredths(hundredthsOf(lateFee.amount));
      if (!("waive" in lateFee) && hundredthsOf(asked) === 0) {
        throw lateFeeErrors.reasonRequired({ computed: fromHundredths(totalOf(fees)), currency });
      }
      const cap = rule.cap === null ? null : fromHundredths(hundredthsOf(rule.cap));
      const refusal =
        "waive" in lateFee ? null : lateFeeAmountRefusal(lateFee.amount, currency, cap);
      if (refusal) throw refusalError(refusal, reservation);
      const held = lateFeesHeld(reservation);
      if (hundredthsOf(asked) < held) {
        throw lateFeeErrors.belowPaid({ paid: fromHundredths(held), currency });
      }

      const waived = "waive" in lateFee;
      const reason = waived ? lateFee.reason : null;
      const previous = fromHundredths(totalOf(fees));
      const answer = { id, number: reservation.number, currency, previous, amount: asked };
      if (
        previous === asked &&
        fees.every((fee) => !fee.suggested && (fee.waivedAt !== null) === waived)
      ) {
        return { kind: "done", effectIds: [], answer: { ...answer, changed: false } };
      }

      if (options.confirm) {
        const preview: UpdateLateFeePreview = {
          summary: waived
            ? `Cancel the late fees of reservation #${reservation.number} (${previous} ${currency})${reason ? `: ${reason}` : ""}. The customer owes nothing for them any more. No message goes to the customer.`
            : `Change the late fees of reservation #${reservation.number} from ${previous} ${currency} to ${asked} ${currency}. Nothing is collected by itself, and no message goes to the customer.`,
          reservation: { id, number: reservation.number },
          previous,
          amount: asked,
          currency,
          reason,
          feesHash: fees
            .map(
              (fee) => `${fee.id}:${fee.amount}:${fee.suggested}:${fee.waivedAt?.getTime() ?? ""}`,
            )
            .join("|"),
        };
        const asking = await options.confirm(preview, tx);
        if (asking) return { kind: "confirm", refusal: asking };
      }

      const now = new Date(Math.floor(Date.now() / 1000) * 1000);
      const shares = shareLateFee(asked, fees, currency, await readLateFeesBilled(tx, id));
      for (const [index, fee] of fees.entries()) {
        await tx
          .update(reservationLateFees)
          .set({
            amount: shares[index] ?? "0.00",
            suggested: false,
            waivedAt: waived ? now : null,
            waiveReason: reason,
            updatedAt: now,
          })
          .where(eq(reservationLateFees.id, fee.id));
      }
      await tx.insert(reservationActivity).values({
        id: nanoid(),
        reservationId: id,
        userId: caller.userId,
        activityType: waived ? "late_fee_waived" : "late_fee_adjusted",
        metadata: {
          actor: activityActor(caller.transport),
          amount: asked,
          previous,
          currency,
          ...(reason ? { reason } : {}),
        },
      });
      const effectIds = await closeLateFeeRequests(tx, storeId, id);
      return { kind: "done", effectIds, answer: { ...answer, changed: true } };
    });
  } catch (error) {
    if (isReservationChangeBusyError(error)) throw reservationErrors.busy(id);
    throw error;
  }
  if (outcome.kind === "confirm") return raiseConfirmation(outcome.refusal);

  if (outcome.effectIds.length > 0) caller.ports.dispatchEffects(outcome.effectIds);
  if (outcome.answer.changed) {
    caller.ports.afterCommit({
      type: "reservation.lateFeeChanged",
      store: caller.store,
      reservationId: id,
    });
  }
  return outcome.answer;
}

// --- Reading -------------------------------------------------------------------

/** What a return being filled in would charge now; nothing is written. */
export async function previewLateFee(
  storeId: string,
  input: PreviewLateFeeInput,
): Promise<LateFeePreview> {
  const reservation = await readLateFeeReservation(db, storeId, input.id);
  if (!reservation) throw reservationErrors.notFound(input.id);
  const returnedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  const quote =
    reservation.status === "ongoing"
      ? await quoteReturnLateFee(db, storeId, reservation, {
          returnedAt,
          returning:
            input.lines &&
            new Map(input.lines.map((line) => [line.reservationItemId, line.quantity])),
        })
      : null;
  return {
    currency: reservation.currency,
    dueAt: reservation.endDate,
    returnedAt,
    late: quote?.late ?? false,
    lateMinutes: quote?.lateMinutes ?? 0,
    computed: quote?.computedAmount ?? "0.00",
    maxAmount: quote?.maxAmount ?? null,
    suggestedOnly: quote?.suggestedOnly ?? false,
    ruleSnapshot: reservation.lateFeeRule,
  };
}

/**
 * Where a reservation stands on its late fees, as its reader may see it; null
 * when it was created without a rule. `now` prices the return of everything
 * still out, while the rental runs.
 */
export async function readLateFee(
  executor: Reader,
  reader: { storeId: string; payments: boolean; customers: boolean },
  id: string,
  now: Date = new Date(),
): Promise<LateFee | null> {
  const reservation = await readLateFeeReservation(executor, reader.storeId, id);
  if (!reservation?.lateFeeRule) return null;
  const quote =
    reservation.status === "ongoing"
      ? await quoteReturnLateFee(executor, reader.storeId, reservation, { returnedAt: now })
      : null;
  const balance = getLateFeeBalance(reservation, reservation.currency);
  const waived = reservation.lateFees.filter((fee) => fee.waivedAt !== null);
  return {
    ruleSnapshot: reservation.lateFeeRule,
    estimated: quote?.late
      ? {
          amount: quote.computedAmount,
          lateMinutes: quote.lateMinutes,
          suggestedOnly: quote.suggestedOnly,
        }
      : null,
    applied: balance.applied.toFixed(2),
    waived: fromHundredths(waived.reduce((sum, fee) => sum + hundredthsOf(fee.computedAmount), 0)),
    fees: reservation.lateFees.map((fee) => ({
      id: fee.id,
      returnId: fee.returnId,
      reservationItemId: fee.reservationItemId,
      quantity: fee.quantity,
      dueAt: fee.dueAt,
      returnedAt: fee.returnedAt,
      computed: decimalOf(fee.computedAmount),
      amount: decimalOf(fee.amount),
      suggested: fee.suggested,
      waivedAt: fee.waivedAt,
      waiveReason: reader.customers ? fee.waiveReason : null,
    })),
    paid: reader.payments ? balance.paid.toFixed(2) : null,
    due: reader.payments ? balance.due.toFixed(2) : null,
  };
}

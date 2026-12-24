import { type SQL, and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";

import { enqueueEffects } from "@louez/api/platform/effects";
import { closeLateFeeRequests, readLateFeeReservation } from "@louez/api/services/late-fee-records";
import {
  type Database,
  type Transaction,
  apiEffects,
  markReservationIds,
  payments,
  reservationActivity,
  reservations,
  stores,
} from "@louez/db";
import { getLateFeeBalance } from "@louez/utils";

import { log } from "@/lib/evlog";
import { fromStripeCents, toStripeCents } from "@/lib/stripe";

import {
  type AttemptFact,
  type DepositIntent,
  type HoldActivity,
  type HoldOutcome,
  type HoldRow,
  type HoldWrites,
  type IntentRefusal,
  absentAttemptTransition,
  bindDepositIntent,
  depositHoldTransition,
  holdRowStateOf,
  intentHoldsNothing,
  intentStateOf,
  reservationRelationOf,
} from "./util.deposit-hold-transition";

// The one writer of a deposit hold. Whoever learns something of a PaymentIntent (the
// store's request, the customer's page, the Connect webhook, the outbox's release)
// hands it here as Stripe has it, with the connected account it was read on.
// `settleDepositIntent` locks the reservation, lets util.deposit-hold-transition.ts
// decide, and writes in one transaction: the hold's row, the reservation's deposit, the
// capture, the activity line and the outbox row of a release that became owed. Nothing
// else writes a `deposit_hold` or `deposit_capture` row, or a reservation's deposit
// status once a hold is asked for; deposit-hold.ts only inserts the attempt it claims,
// and `closeAbsentAttempt`, the only closure of an attempt as absent, closes one Stripe
// holds nothing for. An attempt also ends when its own PaymentIntent is settled here
// (authorized, captured, cancelled, failed). No hold row is ever deleted: a closed
// attempt keeps its row, so its PaymentIntent, should Stripe make it after all, is
// still recorded.
//
// Louez itself creates exactly one PaymentIntent per attempt, under one idempotency
// key; what is left open each starts from a PaymentIntent altered or created by hand
// in the store's Stripe account:
//   1. one Louez had not found when its attempt was closed is refused when its event
//      arrives, and only the logs say so;
//   2. one that read empty at the closure and was confirmed again afterwards is
//      refused the same way;
//   3. one captured there keeps its attempt open; Louez does not record that money (a
//      manual deposit payment is capped at the deposit still to collect);
//   4. a second PaymentIntent given by hand the same reservation and attempt reference
//      as an attempt, with matching amount, currency and card, settles that attempt
//      when Louez finds it, whatever evidence exists about another unmatched
//      PaymentIntent of that attempt, which then stays at Stripe untracked.

const isHeld = (status: string | null) => status === "authorized" || status === "captured";

/** The amount of a PaymentIntent as `payments.amount` stores it, `decimal(10,2)`. */
const storedAmount = (minor: number, currency: string) =>
  fromStripeCents(minor, currency).toFixed(2);

type LockedDeposit = {
  readonly storeId: string;
  readonly depositStatus: string | null;
  readonly depositPaymentIntentId: string | null;
  /** The store's connected account today. */
  readonly currentAccountId: string | null;
  readonly holds: readonly HoldRow[];
  /** The customer's own PaymentIntents Louez created (`recordCustomerIntent`). */
  readonly customerIntents: readonly CustomerIntent[];
};

/**
 * Locks the reservation, then reads its hold rows, the customer's own PaymentIntents
 * Louez created and its store's connected account: every writer of a hold row holds
 * that lock, so what is read here is what is decided on.
 */
async function lockDeposit(
  tx: Transaction,
  ref: { readonly reservationId: string; readonly storeId?: string },
): Promise<LockedDeposit | null> {
  const [reservation] = await tx
    .select({
      storeId: reservations.storeId,
      depositStatus: reservations.depositStatus,
      depositPaymentIntentId: reservations.depositPaymentIntentId,
    })
    .from(reservations)
    .where(
      and(
        eq(reservations.id, ref.reservationId),
        ref.storeId ? eq(reservations.storeId, ref.storeId) : undefined,
      ),
    )
    .for("update");
  if (!reservation) return null;

  const [store] = await tx
    .select({ accountId: stores.stripeAccountId })
    .from(stores)
    .where(eq(stores.id, reservation.storeId));
  return {
    ...reservation,
    currentAccountId: store?.accountId ?? null,
    holds: await readHoldRows(tx, ref.reservationId),
    customerIntents: await readCustomerIntents(tx, ref.reservationId),
  };
}

/** The reservation's hold rows, as a decision reads them. */
export async function readHoldRows(
  database: Database | Transaction,
  reservationId: string,
): Promise<HoldRow[]> {
  const rows = await database
    .select({
      id: payments.id,
      status: payments.status,
      paymentIntentId: payments.stripePaymentIntentId,
      accountId: payments.stripeAccountId,
      releaseOwedAt: payments.releaseOwedAt,
      amountMinor: payments.grossMinor,
      currency: payments.currency,
      paymentMethodId: payments.stripePaymentMethodId,
    })
    .from(payments)
    .where(and(eq(payments.reservationId, reservationId), eq(payments.type, "deposit_hold")));
  return rows.map(({ releaseOwedAt, ...row }) => ({ ...row, releaseOwed: releaseOwedAt !== null }));
}

/** What a write says of itself on the reservation's activity. */
type SettleContext = {
  /** Who asked: null for the customer, the webhook and the outbox. */
  readonly actorUserId: string | null;
  /** The activity line's text, by kind; the webhook gives none. */
  readonly descriptions?: Partial<Record<HoldActivity, string>>;
  /** Why the store captured, kept on the hold and on its capture. */
  readonly captureReason?: string | null;
  /** Why the provider refused, on the line of a failed attempt. */
  readonly failure?: string;
};

/**
 * One activity line per PaymentIntent and kind, whoever writes it first: an event
 * delivered again, or the webhook after the dashboard, adds none. The store's request
 * completes, with who asked and why, the line the webhook wrote before it.
 */
async function writeHoldActivity(
  tx: Transaction,
  input: {
    readonly reservationId: string;
    readonly type: HoldActivity;
    readonly paymentIntentId: string | null;
    readonly metadata: Record<string, unknown>;
    readonly context: SettleContext;
  },
): Promise<void> {
  const description = input.context.descriptions?.[input.type];
  const [line] = input.paymentIntentId
    ? await tx
        .select({ id: reservationActivity.id })
        .from(reservationActivity)
        .where(
          and(
            eq(reservationActivity.reservationId, input.reservationId),
            eq(reservationActivity.activityType, input.type),
            sql`JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, '$.paymentIntentId')) = ${input.paymentIntentId}`,
            // The webhook's line of a failed payment is one per Stripe event.
            sql`JSON_EXTRACT(${reservationActivity.metadata}, '$.stripeEventId') IS NULL`,
          ),
        )
        .limit(1)
    : [];
  if (!line) {
    await tx.insert(reservationActivity).values({
      id: nanoid(),
      reservationId: input.reservationId,
      userId: input.context.actorUserId,
      activityType: input.type,
      description,
      metadata: input.metadata,
      createdAt: new Date(),
    });
    return;
  }
  // Only the writer that made the change describes it: a release that finds the hold
  // captured leaves the capture's line as its author wrote it.
  if (description === undefined) return;
  await tx
    .update(reservationActivity)
    .set({ userId: input.context.actorUserId, description, metadata: input.metadata })
    .where(eq(reservationActivity.id, line.id));
}

const activityMetadata = (type: HoldActivity, intent: DepositIntent, context: SettleContext) => {
  const amount = fromStripeCents(intent.amountMinor, intent.currency);
  const base = { paymentIntentId: intent.paymentIntentId, amount, currency: intent.currency };
  if (type === "deposit_authorized") {
    return { ...base, expiresAt: intent.captureBefore?.toISOString() ?? null };
  }
  if (type === "deposit_captured") {
    const captured = fromStripeCents(intent.capturedMinor, intent.currency);
    return {
      ...base,
      amount: captured,
      capturedAmount: captured,
      originalAmount: amount,
      reason: context.captureReason ?? null,
    };
  }
  if (type === "deposit_failed") {
    return { ...base, error: context.failure ?? `Stripe: ${intent.status}` };
  }
  return base;
};

/** Writes the hold row of a PaymentIntent, on its row or on a new one; returns its id. */
async function writeHoldRow(
  tx: Transaction,
  input: {
    readonly reservationId: string;
    readonly accountId: string;
    readonly intent: DepositIntent;
    readonly row: HoldRow | null;
    readonly write: Exclude<HoldWrites["row"], null | "close">;
    readonly context: SettleContext;
  },
): Promise<string> {
  const { intent, row, write } = input;
  const now = new Date();
  const amount = storedAmount(intent.amountMinor, intent.currency);
  // What the PaymentIntent holds, written once it holds it: an attempt keeps what it
  // was sent with until then.
  const held =
    write.status === "authorized"
      ? {
          amount,
          stripePaymentMethodId: intent.paymentMethodId,
          authorizationExpiresAt: intent.captureBefore,
          currency: intent.currency,
          // Billing facts (contract Q36): a hold is never insured rental money.
          grossMinor: intent.amountMinor,
          insuranceShareMinor: 0,
          origin: "deposit" as const,
        }
      : {};
  const captured =
    write.status === "completed"
      ? {
          capturedAmount: storedAmount(intent.capturedMinor, intent.currency),
          notes: input.context.captureReason ?? undefined,
          paidAt: now,
        }
      : {};

  if (row) {
    await tx
      .update(payments)
      .set({
        ...held,
        ...captured,
        status: write.status,
        stripePaymentIntentId: intent.paymentIntentId,
        stripeAccountId: input.accountId,
        releaseOwedAt: write.releaseOwed ? sql`COALESCE(${payments.releaseOwedAt}, NOW())` : null,
        // A request that still asks about a pending attempt keeps its claim.
        claimedUntil: write.status === "pending" ? undefined : null,
        claimToken: write.status === "pending" ? undefined : null,
        // The hold is over: a capture of it takes no late fee any more, or has taken it.
        ...(write.status === "pending" || write.status === "authorized" ? {} : NOT_CAPTURED),
        // Holds recorded before the billing facts existed get them with their capture.
        ...(write.status === "completed"
          ? {
              grossMinor: sql`COALESCE(${payments.grossMinor}, ${intent.amountMinor})`,
              insuranceShareMinor: sql`COALESCE(${payments.insuranceShareMinor}, 0)`,
              origin: sql`COALESCE(${payments.origin}, 'deposit')`,
            }
          : {}),
        updatedAt: now,
      })
      .where(eq(payments.id, row.id));
    return row.id;
  }

  const id = nanoid();
  await tx.insert(payments).values({
    id,
    reservationId: input.reservationId,
    amount,
    type: "deposit_hold",
    method: "stripe",
    stripePaymentIntentId: intent.paymentIntentId,
    stripePaymentMethodId: intent.paymentMethodId,
    stripeAccountId: input.accountId,
    currency: intent.currency,
    grossMinor: intent.amountMinor,
    insuranceShareMinor: 0,
    origin: "deposit",
    ...held,
    ...captured,
    status: write.status,
    releaseOwedAt: write.releaseOwed ? sql`NOW()` : null,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

/**
 * What a capture that also takes late fees keeps for damage or loss, the rest of it, as
 * its request split it; null for any other capture, which says nothing of it.
 */
const keptWithLateFees = ({ capturedMinor, lateFeeMinor = 0, currency }: DepositIntent) =>
  lateFeeMinor > 0 && capturedMinor > lateFeeMinor
    ? storedAmount(capturedMinor - lateFeeMinor, currency)
    : null;

/** The `deposit_capture` row of a PaymentIntent: written once (`created`), whoever records it first. */
async function ensureCaptureRow(
  tx: Transaction,
  input: {
    readonly reservationId: string;
    readonly accountId: string;
    readonly intent: DepositIntent;
    readonly reason: string | null;
  },
): Promise<{ readonly id: string; readonly created: boolean } | null> {
  const { intent } = input;
  if (!(intent.capturedMinor > 0)) return null;
  const now = new Date();
  const [recorded] = await tx
    .select({ id: payments.id })
    .from(payments)
    .where(
      and(
        eq(payments.reservationId, input.reservationId),
        eq(payments.type, "deposit_capture"),
        eq(payments.stripePaymentIntentId, intent.paymentIntentId),
      ),
    )
    .limit(1);
  if (recorded) {
    if (input.reason !== null) {
      await tx
        .update(payments)
        .set({ notes: input.reason, updatedAt: now })
        .where(eq(payments.id, recorded.id));
    }
    return { id: recorded.id, created: false };
  }
  const id = nanoid();
  await tx.insert(payments).values({
    id,
    reservationId: input.reservationId,
    amount: storedAmount(intent.capturedMinor, intent.currency),
    type: "deposit_capture",
    method: "stripe",
    status: "completed",
    stripePaymentIntentId: intent.paymentIntentId,
    // The service matches Stripe's application fees on it.
    stripeChargeId: intent.chargeId,
    stripeAccountId: input.accountId,
    currency: intent.currency,
    grossMinor: intent.capturedMinor,
    insuranceShareMinor: 0,
    origin: "deposit",
    keptAmount: keptWithLateFees(intent),
    notes: input.reason,
    paidAt: now,
    createdAt: now,
    updatedAt: now,
  });
  return { id, created: true };
}

/**
 * The late fees the store took with a capture, recorded with it, in its transaction:
 * a `late_fee` payment kept from the capture, at most what is still owed for them. They
 * were reserved for it (`reserveLateFeeCapture`); should they be owed no more all the
 * same (their return undone since, the reservation lapsed), what was taken for them
 * stays the customer's, left to give back with the deposit (`depositLedger`). It is
 * the capture's own money, whose charge the capture's row names, so it names none.
 * Returns the outbox rows that expire the sessions its open link left.
 */
async function writeCapturedLateFee(
  tx: Transaction,
  input: {
    readonly storeId: string;
    readonly reservationId: string;
    readonly capturePaymentId: string;
    readonly intent: DepositIntent;
  },
): Promise<string[]> {
  const { storeId, reservationId, intent } = input;
  const asked = Math.min(intent.lateFeeMinor ?? 0, intent.capturedMinor);
  if (asked <= 0) return [];
  const reservation = await readLateFeeReservation(tx, storeId, reservationId);
  if (!reservation || reservation.currency !== intent.currency) return [];
  const { due } = getLateFeeBalance(reservation, intent.currency);
  const keptMinor = Math.min(asked, toStripeCents(due, intent.currency));
  if (keptMinor <= 0) return [];
  const now = new Date();
  await tx.insert(payments).values({
    id: nanoid(),
    reservationId,
    amount: storedAmount(keptMinor, intent.currency),
    type: "late_fee",
    method: "other",
    status: "completed",
    retainedFromPaymentId: input.capturePaymentId,
    currency: intent.currency,
    grossMinor: keptMinor,
    insuranceShareMinor: 0,
    origin: "deposit",
    paidAt: now,
    createdAt: now,
    updatedAt: now,
  });
  return closeLateFeeRequests(tx, storeId, reservationId);
}

async function writeReservationDeposit(
  tx: Transaction,
  reservationId: string,
  status: Exclude<HoldWrites["reservation"], null>,
  intent: DepositIntent | null,
): Promise<void> {
  // The reservation references the PaymentIntent it holds, or that was captured.
  const referenced = status === "authorized" || status === "captured" ? intent : null;
  const held = status === "authorized" ? intent : null;
  // Drizzle leaves a column alone for undefined.
  await tx
    .update(reservations)
    .set({
      depositStatus: status,
      depositPaymentIntentId: referenced?.paymentIntentId,
      // Null when the provider states no deadline: an older hold's date is not this one's.
      depositAuthorizationExpiresAt: held ? held.captureBefore : undefined,
      // The card that carries the hold.
      stripePaymentMethodId: held?.paymentMethodId ?? undefined,
      updatedAt: new Date(),
    })
    .where(eq(reservations.id, reservationId));
}

/**
 * A request's claim on the store's attempt: the random token it wrote in the attempt's
 * `claim_token` when it claimed it. No other request writes the same, so the token
 * names the claim and its owner: only that request renews it, gives it back, or writes
 * for the attempt under it. Renewing moves `claimed_until`, never the token.
 */
export type AttemptClaim = {
  readonly attemptId: string;
  readonly reservationId: string;
  readonly token: string;
};

/**
 * Whether the request that holds `claim` holds it still. Called under the
 * reservation's row lock, which every writer of the claim takes first; it then locks
 * the attempt's row. Held only while the attempt is pending under that very token: one
 * another request claimed, gave back or settled meanwhile (the webhook clears the
 * token when it records the attempt's PaymentIntent) is not this request's any more.
 */
export async function holdsClaim(tx: Transaction, claim: AttemptClaim): Promise<boolean> {
  const [row] = await tx
    .select({ status: payments.status, token: payments.claimToken })
    .from(payments)
    .where(eq(payments.id, claim.attemptId))
    .for("update");
  return row?.status === "pending" && row.token === claim.token;
}

/** Locks the reservation's row: the first lock of every write about a claim. */
export async function lockReservationRow(tx: Transaction, reservationId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: reservations.id })
    .from(reservations)
    .where(eq(reservations.id, reservationId))
    .for("update");
  return row !== undefined;
}

/** The reservation of a capture's late fees on its hold, and the attempt that owns it. */
export type LateFeeCaptureClaim = {
  readonly storeId: string;
  readonly reservationId: string;
  readonly holdPaymentId: string;
  /** The random value this attempt wrote: no other attempt writes the same. */
  readonly attempt: string;
  /** What the capture takes for late fees, as stored. */
  readonly amount: string;
  /** How long the reservation lasts from each time it is written. */
  readonly seconds: number;
};

export type LateFeeCaptureReservation =
  | { readonly status: "reservation_not_found" }
  /** No row says the hold is live: nothing to reserve on. */
  | { readonly status: "hold_not_found" }
  /** Another capture of this hold is under way, or ended without an answer. */
  | { readonly status: "busy" }
  /** More than is still owed for them. */
  | { readonly status: "exceeds_due" }
  | {
      readonly status: "reserved";
      readonly claim: LateFeeCaptureClaim;
      /** The outbox rows that expire the sessions its payment link left. */
      readonly effectIds: readonly string[];
    };

/** Whole seconds, as the column holds it. */
const reservedUntil = (seconds: number) =>
  new Date((Math.floor(Date.now() / 1000) + seconds) * 1000);

const holdBeingCaptured = {
  id: payments.id,
  status: payments.status,
  reserved: payments.lateFeeReserved,
  until: payments.lateFeeReservedUntil,
  total: payments.lateFeeCaptureTotal,
  attempt: payments.lateFeeCaptureAttempt,
};

/**
 * The hold's row, locked after its reservation's, with whether a capture that takes late
 * fees has it: while it does, no other capture of the hold is sent to Stripe.
 */
async function lockHoldBeingCaptured(
  tx: Transaction,
  ref: { readonly reservationId: string; readonly paymentIntentId: string },
) {
  const [hold] = await tx
    .select(holdBeingCaptured)
    .from(payments)
    .where(
      and(
        eq(payments.reservationId, ref.reservationId),
        eq(payments.type, "deposit_hold"),
        eq(payments.stripePaymentIntentId, ref.paymentIntentId),
      ),
    )
    .for("update");
  if (!hold || hold.status !== "authorized") return null;
  return { ...hold, live: hold.until !== null && hold.until.getTime() > Date.now() };
}

/** Whether a capture that takes late fees has the hold: any other one waits for it. */
export async function isHoldBeingCaptured(
  database: Database,
  ref: { readonly reservationId: string; readonly paymentIntentId: string },
): Promise<boolean> {
  return database.transaction(async (tx) => {
    if (!(await lockReservationRow(tx, ref.reservationId))) return false;
    return (await lockHoldBeingCaptured(tx, ref))?.live ?? false;
  });
}

/**
 * Reserves the late fees a capture is about to take, on its hold, under the
 * reservation's lock: Stripe is asked outside it, and until the capture is recorded or
 * refused no one else collects them (`getLateFeeBalance`), a payment by hand, the
 * deposit held or a payment link, whose open ones are closed here.
 *
 * The reservation belongs to the attempt that wrote it. While that attempt runs, any
 * other one on this hold is `busy`, the same amounts included. Once it ended without
 * knowing whether Stripe captured (`leaveLateFeeCapture`), only the same capture, the
 * same total and the same late fees, takes it up: Stripe answers it by its key. It
 * lapses by itself, should this process stop: the webhook records the capture meanwhile.
 */
export async function reserveLateFeeCapture(
  database: Database,
  input: {
    readonly reservationId: string;
    readonly storeId: string;
    readonly paymentIntentId: string;
    /** What the capture takes for late fees, and in all, as stored (`decimal(10,2)`). */
    readonly amount: string;
    readonly total: string;
    readonly seconds: number;
  },
): Promise<LateFeeCaptureReservation> {
  const { reservationId, storeId, amount, total, seconds } = input;
  return database.transaction(async (tx) => {
    if (!(await lockReservationRow(tx, reservationId))) return { status: "reservation_not_found" };
    const hold = await lockHoldBeingCaptured(tx, input);
    if (!hold) return { status: "hold_not_found" };
    const resumed =
      hold.live && hold.attempt === null && hold.reserved === amount && hold.total === total;
    if (hold.live && !resumed) return { status: "busy" };
    if (!(await owesLateFees(tx, input, hold.id))) return { status: "exceeds_due" };
    const attempt = nanoid();
    await tx
      .update(payments)
      .set({
        lateFeeReserved: amount,
        lateFeeReservedUntil: reservedUntil(seconds),
        lateFeeCaptureTotal: total,
        lateFeeCaptureAttempt: attempt,
      })
      .where(eq(payments.id, hold.id));
    return {
      status: "reserved",
      claim: { storeId, reservationId, holdPaymentId: hold.id, attempt, amount, seconds },
      effectIds: await closeLateFeeRequests(tx, storeId, reservationId),
    };
  });
}

/**
 * Whether `amount` of late fees is still owed to the capture of `holdPaymentId`: what
 * that hold itself reserves is this capture's own, what any other one does is not.
 */
async function owesLateFees(
  tx: Transaction,
  ref: { readonly storeId: string; readonly reservationId: string; readonly amount: string },
  holdPaymentId: string,
): Promise<boolean> {
  const reservation = await readLateFeeReservation(tx, ref.storeId, ref.reservationId);
  if (!reservation) return false;
  const payments = reservation.payments.filter((row) => row.id !== holdPaymentId);
  const { due } = getLateFeeBalance({ ...reservation, payments }, reservation.currency);
  return Math.round(Number(ref.amount) * 100) <= Math.round(due * 100);
}

/**
 * The last check before Stripe is asked for the capture, under the reservation's lock,
 * once the sessions of the late fees are settled: this attempt still owns the
 * reservation, renewed here, and the fees are still owed. A session paid while the
 * reservation was being made may have been recorded by its webhook since, and leaves
 * nothing to settle: it is seen here.
 */
export async function confirmLateFeeCapture(
  database: Database,
  claim: LateFeeCaptureClaim,
): Promise<"confirmed" | "exceeds_due" | "lost"> {
  return database.transaction(async (tx) => {
    if (!(await lockReservationRow(tx, claim.reservationId))) return "lost";
    const [hold] = await tx
      .select(holdBeingCaptured)
      .from(payments)
      .where(eq(payments.id, claim.holdPaymentId))
      .for("update");
    if (hold?.status !== "authorized" || hold.attempt !== claim.attempt) return "lost";
    if (!(await owesLateFees(tx, claim, hold.id))) return "exceeds_due";
    await tx
      .update(payments)
      .set({ lateFeeReservedUntil: reservedUntil(claim.seconds) })
      .where(eq(payments.id, hold.id));
    return "confirmed";
  });
}

/** The hold's row while the attempt still owns its reservation. */
const ownedBy = (claim: LateFeeCaptureClaim) =>
  and(eq(payments.id, claim.holdPaymentId), eq(payments.lateFeeCaptureAttempt, claim.attempt));

/** No capture has the hold. */
const NOT_CAPTURED = {
  lateFeeReserved: null,
  lateFeeReservedUntil: null,
  lateFeeCaptureTotal: null,
  lateFeeCaptureAttempt: null,
} as const;

/** Gives back what the attempt reserved, when nothing was captured. */
export async function releaseLateFeeCapture(
  database: Database,
  claim: LateFeeCaptureClaim,
): Promise<void> {
  await database.update(payments).set(NOT_CAPTURED).where(ownedBy(claim));
}

/**
 * Ends the attempt without knowing whether Stripe captured: the late fees stay reserved,
 * and only the same capture may take them up (`reserveLateFeeCapture`).
 */
export async function leaveLateFeeCapture(
  database: Database,
  claim: LateFeeCaptureClaim,
): Promise<void> {
  await database.update(payments).set({ lateFeeCaptureAttempt: null }).where(ownedBy(claim));
}

export type SettledDepositIntent =
  | { readonly status: "reservation_not_found" }
  /** The PaymentIntent is not written on this reservation: nothing was. */
  | { readonly status: "refused"; readonly reason: IntentRefusal }
  | {
      readonly status: "settled";
      readonly outcome: HoldOutcome;
      /** The `deposit_capture` row of the PaymentIntent, when it was captured. */
      readonly capturePaymentId: string | null;
      /** The `late_fee` rows kept from that capture. */
      readonly lateFeePaymentIds: readonly string[];
      /**
       * The outbox rows added for a release that became owed, or for the late fees the
       * capture paid: hand them to the dispatcher.
       */
      readonly effectIds: readonly string[];
    };

/**
 * Writes what Stripe says of one PaymentIntent, read on `accountId`: its hold row, the
 * reservation's deposit while it may reference it, its capture, its activity line and,
 * when the reservation holds another, the outbox row that asks for its release. All
 * in one transaction, under the reservation's row lock, so the same PaymentIntent in
 * the same state is written once whoever comes first, and a snapshot older than what
 * was written changes nothing.
 */
export async function settleDepositIntent(
  database: Database,
  input: {
    readonly reservationId: string;
    /** Checked when given. The webhook checks the connected account instead. */
    readonly storeId?: string;
    readonly accountId: string;
    /** As Stripe has it now. */
    readonly intent: DepositIntent;
  } & SettleContext,
): Promise<SettledDepositIntent> {
  return database.transaction(async (tx) => {
    const deposit = await lockDeposit(tx, input);
    if (!deposit) return { status: "reservation_not_found" };
    return writeDepositIntent(tx, deposit, input);
  });
}

/**
 * `settleDepositIntent` for the request that claimed the store's attempt and read the
 * PaymentIntent from Stripe: it writes only while it still holds its claim
 * (`holdsClaim`), and else writes nothing and answers `claim_lost`. What it read
 * before it lost the claim is never written: the attempt's state is then what another
 * request, or the webhook, recorded from its own read of Stripe.
 */
export async function settleClaimedIntent(
  database: Database,
  input: Parameters<typeof settleDepositIntent>[1] & { readonly claim: AttemptClaim },
): Promise<SettledDepositIntent | { readonly status: "claim_lost" }> {
  return database.transaction(async (tx) => {
    const deposit = await lockDeposit(tx, input);
    if (!deposit) return { status: "reservation_not_found" };
    if (!(await holdsClaim(tx, input.claim))) return { status: "claim_lost" };
    return writeDepositIntent(tx, deposit, input);
  });
}

async function writeDepositIntent(
  tx: Transaction,
  deposit: LockedDeposit,
  input: Parameters<typeof settleDepositIntent>[1],
): Promise<SettledDepositIntent> {
  const { intent, accountId, reservationId } = input;
  const binding = bindDepositIntent({
    reservationId,
    holds: deposit.holds,
    intent,
    accountId,
    believedAccount:
      deposit.currentAccountId === accountId ||
      deposit.customerIntents.some(
        (created) =>
          created.paymentIntentId === intent.paymentIntentId && created.accountId === accountId,
      ),
  });
  if (!binding.ok) return { status: "refused", reason: binding.reason };

  const rowState = holdRowStateOf(binding.row);
  const writes = depositHoldTransition(
    rowState,
    intentStateOf(intent.status),
    reservationRelationOf(deposit, intent.paymentIntentId),
  );
  if (writes.outcome === "stale") {
    log.info(
      "deposit-hold",
      `${intent.paymentIntentId} read ${intent.status} on reservation ${reservationId}, whose row is ${rowState}: nothing written`,
    );
  }

  const rowId =
    writes.row && writes.row !== "close"
      ? await writeHoldRow(tx, {
          reservationId,
          accountId,
          intent,
          row: binding.row,
          write: writes.row,
          context: input,
        })
      : (binding.row?.id ?? null);
  if (writes.reservation) {
    await writeReservationDeposit(tx, reservationId, writes.reservation, intent);
  }
  const capture = writes.capture
    ? await ensureCaptureRow(tx, {
        reservationId,
        accountId,
        intent,
        reason: input.captureReason ?? null,
      })
    : null;
  const lateFeeEffectIds = capture?.created
    ? await writeCapturedLateFee(tx, {
        storeId: deposit.storeId,
        reservationId,
        capturePaymentId: capture.id,
        intent,
      })
    : [];
  const lateFeePayments = capture
    ? await tx
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.retainedFromPaymentId, capture.id), eq(payments.type, "late_fee")))
    : [];
  if (writes.activity) {
    await writeHoldActivity(tx, {
      reservationId,
      type: writes.activity,
      paymentIntentId: intent.paymentIntentId,
      metadata: activityMetadata(writes.activity, intent, input),
      context: input,
    });
  }
  // The debt and the work that pays it are one write: a crash after it leaves the
  // outbox row, which the cron runs.
  const releaseEffectIds =
    writes.owesRelease && rowId
      ? await enqueueEffects(tx, deposit.storeId, [
          {
            type: "deposit.holdRelease",
            payload: {
              reservationId,
              paymentId: rowId,
              accountId,
              paymentIntentId: intent.paymentIntentId,
            },
          },
        ])
      : [];
  if (writes.row || writes.reservation || writes.capture) {
    await markReservationIds(tx, [reservationId]);
  }
  return {
    status: "settled",
    outcome: writes.outcome,
    capturePaymentId: capture?.id ?? null,
    lateFeePaymentIds: lateFeePayments.map((row) => row.id),
    effectIds: [...releaseEffectIds, ...lateFeeEffectIds],
  };
}

/**
 * The activity line that records a PaymentIntent Louez created for the customer's own
 * authorization of the deposit, on the store's authorize-deposit page, and the
 * connected account it was created on (`recordCustomerIntent`).
 */
const CUSTOMER_INTENT_ACTIVITY = "deposit_customer_intent";

/** A customer's own PaymentIntent Louez created, and the account it was created on. */
export type CustomerIntent = {
  readonly paymentIntentId: string;
  readonly accountId: string;
};

const customerIntentLineSchema = z.object({
  paymentIntentId: z.string(),
  stripeAccountId: z.string(),
});

/**
 * Records the PaymentIntent Louez created on `accountId` for the customer's own
 * authorization of the deposit, before the page hands it to the customer: its
 * confirmation and its events are read on that account, and believed from it, even once
 * the store has left that account or disconnected (`bindDepositIntent`). A line on the
 * reservation's activity (`payment_initiated`): the customer started the deposit's
 * authorization, for that amount. No hold row: the customer may never confirm it, and
 * a hold row is what the store's attempts, its inbox and its exposure read.
 *
 * Written under the reservation's lock, which archiving takes too: an archived
 * reservation gets no line (`archived`), and the page hands nothing to the customer.
 * The line keeps the reservation out of the archive while the customer may still
 * confirm the PaymentIntent (packages/api services/reservation-archive.ts).
 */
export async function recordCustomerIntent(
  database: Database,
  input: {
    readonly reservationId: string;
    readonly accountId: string;
    readonly paymentIntentId: string;
    readonly amountMinor: number;
    readonly currency: string;
  },
): Promise<"recorded" | "archived" | "reservation_not_found"> {
  return database.transaction(async (tx) => {
    const [reservation] = await tx
      .select({ archivedAt: reservations.archivedAt })
      .from(reservations)
      .where(eq(reservations.id, input.reservationId))
      .for("update");
    if (!reservation) return "reservation_not_found";
    if (reservation.archivedAt) return "archived";
    await tx.insert(reservationActivity).values({
      id: nanoid(),
      reservationId: input.reservationId,
      userId: null,
      activityType: "payment_initiated",
      metadata: {
        kind: CUSTOMER_INTENT_ACTIVITY,
        paymentIntentId: input.paymentIntentId,
        stripeAccountId: input.accountId,
        amount: fromStripeCents(input.amountMinor, input.currency),
        currency: input.currency.toUpperCase(),
      },
      createdAt: new Date(),
    });
    return "recorded";
  });
}

/** The customer's own PaymentIntents Louez created for the reservation, oldest first. */
export async function readCustomerIntents(
  database: Database | Transaction,
  reservationId: string,
): Promise<CustomerIntent[]> {
  const a = reservationActivity;
  const lines = await database
    .select({ metadata: a.metadata })
    .from(a)
    .where(
      and(
        eq(a.reservationId, reservationId),
        eq(a.activityType, "payment_initiated"),
        sql`JSON_UNQUOTE(JSON_EXTRACT(${a.metadata}, '$.kind')) = ${CUSTOMER_INTENT_ACTIVITY}`,
      ),
    )
    .orderBy(asc(a.createdAt), asc(a.id));
  return lines.map(({ metadata }) => {
    const line = customerIntentLineSchema.parse(metadata);
    return { paymentIntentId: line.paymentIntentId, accountId: line.stripeAccountId };
  });
}

/** The account Louez created the customer's own PaymentIntent on, or null when it did not. */
export async function customerIntentAccount(
  database: Database | Transaction,
  ref: { readonly reservationId: string; readonly paymentIntentId: string },
): Promise<string | null> {
  const created = await readCustomerIntents(database, ref.reservationId);
  return (
    created.find((intent) => intent.paymentIntentId === ref.paymentIntentId)?.accountId ?? null
  );
}

/** Why an attempt is closed with nothing held for it at Stripe. */
export type AttemptClosure =
  /** Stripe refused the request, saying why. */
  | { readonly kind: "refused"; readonly message: string }
  /** A complete listing, past the life of the key, holds none. */
  | { readonly kind: "not_found" }
  /** The store checked its Stripe dashboard and declared it found none. */
  | { readonly kind: "declared_by_store" }
  /**
   * The store closes it, and the PaymentIntent Louez found for it, which the writer
   * refused, provably holds nothing (`intentHoldsNothing`): cancelled, or declined.
   */
  | {
      readonly kind: "unmatched_empty";
      readonly paymentIntentId: string;
      readonly status: string;
      readonly reason: IntentRefusal;
    };

/**
 * The activity line of a PaymentIntent found for an attempt and refused: its
 * `metadata.kind`, which the inbox's `deposit_unconfirmed` item reads (packages/api
 * services/inbox.ts), and which blocks the attempt's closing as absent
 * (`closeAbsentAttempt`).
 */
const UNMATCHED_INTENT_ACTIVITY = "deposit_unmatched";

/** The line that says such a PaymentIntent was read again by its id and holds nothing. */
const UNMATCHED_EMPTY_ACTIVITY = "deposit_unmatched_empty";

/**
 * A PaymentIntent found at Stripe for an attempt that the writer refused while it may
 * hold funds, as its activity line recorded it (`recordUnmatchedIntent`).
 */
export type UnmatchedIntent = {
  readonly paymentIntentId: string;
  /** Its status at Stripe, when it was found, or when it was read again. */
  readonly status: string;
  readonly reason: IntentRefusal;
  readonly unmatchedFacts: readonly AttemptFact[];
};

/** The metadata `recordUnmatchedIntent` writes on its line, as it is read back. */
const unmatchedLineSchema = z.object({
  unmatchedPaymentIntentId: z.string(),
  status: z.string(),
  refusal: z.enum([
    "other_reservation",
    "not_a_hold",
    "other_account",
    "unknown_on_account",
    "attempt_bound",
    "facts_mismatch",
  ]) satisfies z.ZodType<IntentRefusal>,
  unmatchedFacts: z.array(
    z.enum(["amount", "currency", "card", "customer"]) satisfies z.ZodType<AttemptFact>,
  ),
});

/**
 * The PaymentIntents found for the attempt and refused: the lines `recordUnmatchedIntent`
 * wrote for this attempt's id, so the evidence of an attempt never weighs on another
 * attempt of the reservation. The line is the evidence, never the hold row: a row that
 * names a PaymentIntent is bound without its facts being compared. A line that cannot
 * be read throws: it is never skipped, so nothing closes the attempt meanwhile.
 */
export async function readUnmatchedIntents(
  database: Database | Transaction,
  attempt: { readonly reservationId: string; readonly attemptId: string },
): Promise<UnmatchedIntent[]> {
  const a = reservationActivity;
  const lines = await database
    .select({ metadata: a.metadata })
    .from(a)
    .where(
      and(
        eq(a.reservationId, attempt.reservationId),
        eq(a.activityType, "payment_updated"),
        sql`JSON_UNQUOTE(JSON_EXTRACT(${a.metadata}, '$.kind')) = ${UNMATCHED_INTENT_ACTIVITY}`,
        sql`JSON_UNQUOTE(JSON_EXTRACT(${a.metadata}, '$.attemptId')) = ${attempt.attemptId}`,
      ),
    )
    .orderBy(asc(a.createdAt), asc(a.id));
  return lines.map(({ metadata }) => {
    const line = unmatchedLineSchema.parse(metadata);
    return {
      paymentIntentId: line.unmatchedPaymentIntentId,
      status: line.status,
      reason: line.refusal,
      unmatchedFacts: line.unmatchedFacts,
    };
  });
}

/**
 * Closes a store's attempt Stripe holds nothing for: its row is kept and set `failed`,
 * so no request asks about it again and the next attempt has a new key, while a
 * PaymentIntent Stripe makes of it after all still finds its row (`bindDepositIntent`).
 * A refusal fails the deposit; the store's closing is recorded with who made it, and,
 * for an `unmatched_empty` one, the PaymentIntent found on the activity line only: the
 * row does not name it, so it is never taken for the row's own PaymentIntent, which
 * `bindDepositIntent` binds without comparing its facts. Only while the request that
 * closes it still holds its claim (`holdsClaim`), else `claim_lost`, and while the row
 * has no PaymentIntent: one the webhook wrote meanwhile on the pending row is left as
 * it is (`settled_meanwhile`).
 *
 * Every closing of an attempt as absent comes here (an attempt also ends when
 * `settleDepositIntent` settles its own PaymentIntent), and a PaymentIntent found for
 * it and refused (`readUnmatchedIntents`) blocks it: the attempt is closed only when
 * the caller brings, for each, a read of it by its id on the attempt's account that
 * holds nothing (`intentHoldsNothing`). Else nothing is written and the first one
 * without that proof is answered: the attempt stays pending, and the store settles it
 * at Stripe. One line per PaymentIntent proven empty records it with the closing.
 */
export async function closeAbsentAttempt(
  database: Database,
  input: {
    readonly reservationId: string;
    readonly storeId: string;
    readonly claim: AttemptClaim;
    readonly closure: AttemptClosure;
    /**
     * The attempt's refused PaymentIntents, each read again by its id on the attempt's
     * account, outside the transaction (`readUnmatchedIntents`): none when it has none.
     */
    readonly unmatchedReads: readonly DepositIntent[];
    readonly actorUserId: string | null;
  },
): Promise<"closed" | "settled_meanwhile" | "claim_lost" | UnmatchedIntent> {
  const { closure } = input;
  const attemptId = input.claim.attemptId;
  return database.transaction(async (tx) => {
    const deposit = await lockDeposit(tx, input);
    if (!deposit || !(await holdsClaim(tx, input.claim))) return "claim_lost";
    const row = deposit.holds.find((hold) => hold.id === attemptId);
    if (!row || row.paymentIntentId !== null) return "settled_meanwhile";
    const unmatched = await readUnmatchedIntents(tx, {
      reservationId: input.reservationId,
      attemptId,
    });
    const provenEmpty: DepositIntent[] = [];
    for (const found of unmatched) {
      const read = input.unmatchedReads.find(
        (intent) => intent.paymentIntentId === found.paymentIntentId,
      );
      if (!read || !intentHoldsNothing(read)) {
        return { ...found, status: read?.status ?? found.status };
      }
      provenEmpty.push(read);
    }
    const writes = absentAttemptTransition({
      refused: closure.kind === "refused",
      reservationHolds: isHeld(deposit.depositStatus),
    });
    await tx
      .update(payments)
      .set({ status: "failed", claimedUntil: null, claimToken: null, updatedAt: sql`NOW()` })
      .where(
        and(
          eq(payments.id, attemptId),
          eq(payments.reservationId, input.reservationId),
          eq(payments.type, "deposit_hold"),
          eq(payments.status, "pending"),
          isNull(payments.stripePaymentIntentId),
        ),
      );
    if (writes.reservation) {
      await writeReservationDeposit(tx, input.reservationId, writes.reservation, null);
    }
    const context = { actorUserId: input.actorUserId };
    if (writes.activity && closure.kind === "refused") {
      const reason = `Échec de l'empreinte: ${closure.message}`;
      await writeHoldActivity(tx, {
        reservationId: input.reservationId,
        type: writes.activity,
        paymentIntentId: null,
        metadata: { paymentIntentId: null, attemptId, error: reason },
        context: { ...context, descriptions: { deposit_failed: reason } },
      });
    }
    if (closure.kind === "declared_by_store" || closure.kind === "unmatched_empty") {
      // Who closed it, and when: the line's author and date.
      const description =
        closure.kind === "declared_by_store"
          ? "Empreinte non confirmée close: la boutique n'a trouvé aucune autorisation chez Stripe"
          : `Empreinte non confirmée close: l'autorisation trouvée chez Stripe (${closure.paymentIntentId}) ne correspondait pas à la demande et ne bloque plus rien`;
      await writeHoldActivity(tx, {
        reservationId: input.reservationId,
        type: "deposit_failed",
        paymentIntentId: null,
        metadata: {
          paymentIntentId: null,
          attemptId,
          closedBy: "store",
          amount:
            row.amountMinor !== null && row.currency
              ? fromStripeCents(row.amountMinor, row.currency)
              : null,
          currency: row.currency,
          ...(closure.kind === "unmatched_empty"
            ? {
                unmatchedPaymentIntentId: closure.paymentIntentId,
                unmatchedStatus: closure.status,
                refusal: closure.reason,
              }
            : {}),
        },
        context: { ...context, descriptions: { deposit_failed: description } },
      });
    }
    for (const read of provenEmpty) {
      await tx.insert(reservationActivity).values({
        id: nanoid(),
        reservationId: input.reservationId,
        userId: input.actorUserId,
        activityType: "payment_updated",
        description: `Autorisation trouvée chez Stripe (${read.paymentIntentId}) pour la demande d'empreinte, différente de la demande: relue chez Stripe, elle ne retient plus rien (statut Stripe: ${read.status}).`,
        metadata: {
          kind: UNMATCHED_EMPTY_ACTIVITY,
          attemptId,
          unmatchedPaymentIntentId: read.paymentIntentId,
          status: read.status,
        },
        createdAt: new Date(),
      });
    }
    await markReservationIds(tx, [input.reservationId]);
    return "closed";
  });
}

/**
 * Leaves a trace of a PaymentIntent found at Stripe for the store's attempt that the
 * writer refused (its facts are not the attempt's, or its metadata names another
 * reservation) while Stripe may hold funds on it: nothing of it is written on a hold
 * row, the attempt stays pending, and an activity line says who found it, when, which
 * PaymentIntent and why it was refused. A dashboard line only (`payment_updated`): the
 * customer's page shows none. One line per attempt and PaymentIntent, its first
 * finding; only while the request still holds its claim, else `claim_lost`. The line
 * blocks the attempt's closing as absent until that PaymentIntent is read empty
 * (`closeAbsentAttempt`).
 */
export async function recordUnmatchedIntent(
  database: Database,
  input: {
    readonly reservationId: string;
    readonly storeId: string;
    readonly claim: AttemptClaim;
    readonly intent: DepositIntent;
    readonly reason: IntentRefusal;
    readonly unmatchedFacts: readonly AttemptFact[];
    readonly actorUserId: string | null;
  },
): Promise<"recorded" | "claim_lost"> {
  const { intent } = input;
  return database.transaction(async (tx) => {
    const deposit = await lockDeposit(tx, input);
    if (!deposit || !(await holdsClaim(tx, input.claim))) return "claim_lost";
    const recorded = await readUnmatchedIntents(tx, {
      reservationId: input.reservationId,
      attemptId: input.claim.attemptId,
    });
    if (recorded.some((found) => found.paymentIntentId === intent.paymentIntentId)) {
      return "recorded";
    }
    await tx.insert(reservationActivity).values({
      id: nanoid(),
      reservationId: input.reservationId,
      userId: input.actorUserId,
      activityType: "payment_updated",
      description: `Autorisation trouvée chez Stripe (${intent.paymentIntentId}) pour la demande d'empreinte, mais différente de la demande: non enregistrée. Annulez-la dans Stripe, puis clôturez la demande. Si vous la prélevez dans Stripe à la place, Louez n'enregistre pas ce montant et la demande reste ouverte: contactez le support Louez.`,
      metadata: {
        kind: UNMATCHED_INTENT_ACTIVITY,
        attemptId: input.claim.attemptId,
        unmatchedPaymentIntentId: intent.paymentIntentId,
        status: intent.status,
        refusal: input.reason,
        unmatchedFacts: input.unmatchedFacts,
        intentAmount: fromStripeCents(intent.amountMinor, intent.currency),
        intentCurrency: intent.currency,
      },
      createdAt: new Date(),
    });
    return "recorded";
  });
}

/** How long after an outbox row was added for a debt before the cron adds another. */
const RELEASE_REQUEUE_HOURS = 24;

/**
 * An outbox row that is still to run for a hold's release, or one added less than a
 * day ago, whatever became of it: a debt that has neither gets a new row.
 */
const releaseInFlight = (paymentId: SQL | string) =>
  sql`EXISTS (
    SELECT 1 FROM ${apiEffects}
    WHERE ${apiEffects.type} = 'deposit.holdRelease'
      AND JSON_UNQUOTE(JSON_EXTRACT(${apiEffects.payload}, '$.paymentId')) = ${paymentId}
      AND (
        ${apiEffects.status} IN ('pending', 'running', 'failed')
        OR ${apiEffects.createdAt} > NOW() - INTERVAL ${sql.raw(String(RELEASE_REQUEUE_HOURS))} HOUR
      )
  )`;

/**
 * The debt, not its outbox row, says what Louez owes: every hold row whose release is
 * owed (`release_owed_at`) has a `deposit.holdRelease` row still to run. One the outbox
 * abandoned (Stripe down for hours, or an instance still running code that had no
 * sender for it) or deleted with its retention gets a new one, a day at most after
 * the last was added, on the database's clock. Bounded per run; the oldest debts
 * first. The new rows' ids, for the dispatcher.
 */
export async function requeueOwedReleases(database: Database, limit = 50): Promise<string[]> {
  const owed = await database
    .select({ id: payments.id, reservationId: payments.reservationId })
    .from(payments)
    .where(
      and(
        eq(payments.type, "deposit_hold"),
        isNotNull(payments.releaseOwedAt),
        sql`NOT ${releaseInFlight(sql`${payments.id}`)}`,
      ),
    )
    .orderBy(asc(payments.releaseOwedAt), asc(payments.id))
    .limit(limit);

  const enqueued: string[] = [];
  for (const debt of owed) {
    const ids = await database.transaction(async (tx) => {
      // Under the lock every writer of a hold row takes, the debt is read again: one
      // Stripe settled meanwhile, or a row another run added, adds nothing.
      const [reservation] = await tx
        .select({ storeId: reservations.storeId })
        .from(reservations)
        .where(eq(reservations.id, debt.reservationId))
        .for("update");
      if (!reservation) return [];
      const [row] = await tx
        .select({
          paymentIntentId: payments.stripePaymentIntentId,
          accountId: payments.stripeAccountId,
          inFlight: sql<number>`${releaseInFlight(debt.id)}`,
        })
        .from(payments)
        .where(
          and(
            eq(payments.id, debt.id),
            eq(payments.type, "deposit_hold"),
            isNotNull(payments.releaseOwedAt),
          ),
        );
      if (!row?.paymentIntentId || !row.accountId || Number(row.inFlight) === 1) return [];
      return enqueueEffects(tx, reservation.storeId, [
        {
          type: "deposit.holdRelease",
          payload: {
            reservationId: debt.reservationId,
            paymentId: debt.id,
            accountId: row.accountId,
            paymentIntentId: row.paymentIntentId,
          },
        },
      ]);
    });
    enqueued.push(...ids);
  }
  return enqueued;
}

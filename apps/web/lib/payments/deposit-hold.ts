import "server-only";

import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import { currencyMinorOf, recordedPaymentAmount } from "@louez/api/services/payment-amount";
import { db, payments, reservations } from "@louez/db";
import {
  type HoldClaim,
  type HoldState,
  ProcessorError,
  type ProcessorHolds,
  type ProofFile,
} from "@louez/payments";
import { chargeableMinor, PROCESSOR_MANIFESTS } from "@louez/payments/manifests";

import { log } from "@/lib/evlog";
import { tryGenerateInvoiceForPayment } from "@/lib/invoicing/service";
import type { DepositCaptureResult, DepositReleaseResult } from "@/lib/reservations/deposit-hold";

import {
  type DepositRow,
  liveDepositHold,
  type LockedDeposit,
  readDepositRows,
  storedAmount,
  writeUnderLock,
} from "./deposit-rows";
import { askProcessor } from "./processor-checkout";

/**
 * A deposit the customer's card answers for at the store's own processor: taken for damage,
 * released, or found over. The processor is asked once, then read: what it says is what is
 * written, whoever heard it first. One that charges the card later (`imprint`) says what it
 * got once it is done: until then, what the store keeps is a `pending` capture.
 */

/** How long one request may keep a hold to itself: every call it makes, at its longest. */
const CLAIM_SECONDS = 90;

interface HoldScope {
  storeId: string;
  reservationId: string;
}

/** The hold the reservation counts on; null when its deposit is not one of these. */
export async function readProcessorHold({
  storeId,
  reservationId,
}: HoldScope): Promise<DepositRow | null> {
  const [row] = await readDepositRows(
    and(
      eq(payments.reservationId, reservationId),
      eq(reservations.storeId, storeId),
      eq(reservations.depositStatus, "authorized"),
      liveDepositHold,
      isNull(payments.releaseOwedAt),
    ),
  );
  return row ?? null;
}

const describeError = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Two requests never act on one hold together: the second is told to try again. */
async function whileClaimed<T>(row: DepositRow, act: () => Promise<T>): Promise<T | null> {
  const [{ affectedRows }] = await db
    .update(payments)
    .set({ claimedUntil: sql`NOW() + INTERVAL ${sql.raw(String(CLAIM_SECONDS))} SECOND` })
    .where(
      and(
        eq(payments.id, row.id),
        liveDepositHold,
        or(isNull(payments.claimedUntil), lt(payments.claimedUntil, sql`NOW()`)),
      ),
    );
  if (affectedRows === 0) return null;
  try {
    return await act();
  } finally {
    await db.update(payments).set({ claimedUntil: null }).where(eq(payments.id, row.id));
  }
}

const reservationHolds = ({ reservation }: LockedDeposit, row: DepositRow) =>
  row.releaseOwedAt === null && reservation.depositStatus === "authorized";

const currencyOf = (row: DepositRow) => row.currency ?? "EUR";

const lineOf = (row: DepositRow) => ({
  amount: Number(row.amount),
  currency: currencyOf(row),
  processor: row.processor,
});

interface Taking {
  reason?: string | null;
  userId?: string | null;
  /** Asked for, and not charged yet: `settleDepositCapture` writes what came of it. */
  collecting?: boolean;
}

/** The processor took part or all of it. Returns the capture's row, once. */
const recordTaken = (
  row: DepositRow,
  amountMinor: number,
  { reason = null, userId = null, collecting = false }: Taking = {},
): Promise<string | null | undefined> =>
  writeUnderLock(row, async (locked) => {
    const { tx, now } = locked;
    const currency = currencyOf(row);
    const amount = storedAmount(amountMinor, currency);
    const [{ affectedRows }] = await tx
      .update(payments)
      .set({
        status: "completed",
        capturedAmount: amount,
        notes: reason ?? undefined,
        releaseOwedAt: null,
        paidAt: now,
        updatedAt: now,
      })
      .where(and(eq(payments.id, row.id), liveDepositHold));
    if (affectedRows === 0) return null;
    const id = nanoid();
    await tx.insert(payments).values({
      id,
      reservationId: row.reservationId,
      amount,
      type: "deposit_capture",
      method: "online",
      status: collecting ? "pending" : "completed",
      processor: row.processor,
      processorPaymentId: row.processorPaymentId,
      currency,
      grossMinor: amountMinor,
      insuranceShareMinor: 0,
      origin: "deposit",
      notes: reason,
      paidAt: collecting ? null : now,
      createdAt: now,
      updatedAt: now,
    });
    await tx
      .update(reservations)
      .set({ depositStatus: "captured", updatedAt: now })
      .where(eq(reservations.id, row.reservationId));
    await locked.log(
      "deposit_captured",
      {
        ...lineOf(row),
        amount: Number(amount),
        capturedAmount: Number(amount),
        originalAmount: Number(row.amount),
        reason,
      },
      userId,
    );
    return id;
  });

/**
 * Nothing is blocked any more; or, `accepted`, the processor said it will release it and has
 * yet to do so: the reservation no longer counts on it, and the pass follows it to its end.
 */
const recordReleased = (
  row: DepositRow,
  { accepted = false, userId = null }: { accepted?: boolean; userId?: string | null } = {},
) =>
  writeUnderLock(row, async (locked) => {
    const { tx, now } = locked;
    const [{ affectedRows }] = await tx
      .update(payments)
      .set(
        accepted
          ? { releaseOwedAt: now, updatedAt: now }
          : { status: "cancelled", releaseOwedAt: null, updatedAt: now },
      )
      .where(and(eq(payments.id, row.id), liveDepositHold));
    if (affectedRows === 0 || !reservationHolds(locked, row)) return;
    await tx
      .update(reservations)
      .set({ depositStatus: "released", updatedAt: now })
      .where(eq(reservations.id, row.reservationId));
    await locked.log("deposit_released", lineOf(row), userId);
  });

type HoldCall = "capture" | "release";

/** Asks one thing of a hold at the most, then reads it. */
const askHold = (
  row: DepositRow,
  ask: (holds: ProcessorHolds, call: Parameters<ProcessorHolds["read"]>) => Promise<HoldState>,
): Promise<HoldState> =>
  askProcessor(row, async ({ holds }, credentials) => {
    const { sessionId, processorPaymentId } = row;
    if (!holds || !sessionId || !processorPaymentId) {
      throw new Error(`${row.processor} keeps no hold for payment ${row.id}`);
    }
    return ask(holds, [
      credentials,
      { checkoutId: sessionId, holdId: processorPaymentId, currency: currencyOf(row) },
    ]);
  });

/**
 * `call`, unless the hold is already over: an earlier request may have reached the processor
 * and lost its answer. Then what the processor says of it. `accepted` when it took the
 * request and still shows the hold: some release one in their own time.
 */
async function actOnHold(
  row: DepositRow,
  call: HoldCall,
  amountMinor = 0,
  claim: HoldClaim = { reason: "", proof: null },
): Promise<{ state: HoldState; accepted: boolean }> {
  let accepted = false;
  const state = await askHold(row, async (holds, [credentials, hold]) => {
    const before = await holds.read(credentials, hold);
    if (before.state !== "held") return before;
    if (call === "capture") {
      // Kept before it is asked: a processor may only say that it took something.
      await db
        .update(payments)
        .set({ capturedAmount: storedAmount(amountMinor, hold.currency) })
        .where(eq(payments.id, row.id));
    }
    let refusal: unknown;
    try {
      await (call === "capture"
        ? holds.capture(credentials, hold, amountMinor, claim)
        : holds.release(credentials, hold));
      accepted = true;
    } catch (error) {
      refusal = error;
    }
    const after = await holds.read(credentials, hold);
    if (after.state === "held" && refusal !== undefined) throw refusal;
    return after;
  });
  return { state, accepted };
}

/**
 * How much a hold gave: what the processor says, else what was last asked of it, which its
 * row keeps, else all of it.
 */
const takenOf = (row: DepositRow, { amountMinor }: { amountMinor: number | null }): number =>
  amountMinor ?? currencyMinorOf(row.capturedAmount ?? row.amount, currencyOf(row));

/** Taken without Louez being told: on the processor's own site, or by a lost answer. */
const recordFound = (
  row: DepositRow,
  state: Extract<HoldState, { state: "captured" | "collecting" }>,
) => {
  const collecting = state.state === "collecting";
  const taken = takenOf(row, collecting ? { amountMinor: null } : state);
  return recordTaken(row, taken, { collecting });
};

const logFailure = (row: DepositRow, call: HoldCall | "read", error: unknown) =>
  log.error({
    payments: {
      event: "deposit_hold_failed",
      call,
      reservationId: row.reservationId,
      processor: row.processor,
      paymentId: row.id,
      error: describeError(error),
    },
  });

/** The processor said no, and still shows the hold: the reason is on its site. */
const refusalOf = (error: unknown) =>
  error instanceof ProcessorError && error.kind === "refused"
    ? ("errors.depositRefusedByProcessor" as const)
    : null;

/**
 * Takes part or all of a hold, for damage or loss. The amount is the text typed, judged as
 * every payment the store records; the processor releases the rest.
 */
export async function captureProcessorHold(
  row: DepositRow,
  input: { amount: string; reason: string; proof: ProofFile | null; userId: string | null },
): Promise<DepositCaptureResult> {
  const currency = currencyOf(row);
  const verdict = recordedPaymentAmount(input.amount, "damage", currency);
  if (!verdict.ok) {
    return {
      ok: false,
      error: verdict.refusal === "too_precise" ? "errors.amountTooPrecise" : "errors.invalidAmount",
    };
  }
  const asked = currencyMinorOf(verdict.amount, currency);
  if (chargeableMinor(PROCESSOR_MANIFESTS[row.processor], asked, currency) !== asked) {
    return { ok: false, error: "errors.amountTooPrecise" };
  }
  if (asked > (row.grossMinor ?? currencyMinorOf(row.amount, currency))) {
    return { ok: false, error: "errors.invalidAmount" };
  }
  const reason = input.reason.trim();
  if (!reason) return { ok: false, error: "errors.reasonRequired" };
  const { proof } = input;
  if (PROCESSOR_MANIFESTS[row.processor].asksProof && !proof) {
    return { ok: false, error: "errors.proofRequired" };
  }

  try {
    const acted = await whileClaimed(row, () =>
      actOnHold(row, "capture", asked, { reason, proof }),
    );
    if (!acted) return { ok: false, error: "errors.stripe.captureFailed" };
    const { state, accepted } = acted;
    if (state.state === "released") {
      await recordReleased(row);
      return { ok: false, error: "errors.stripe.noActiveAuthorization" };
    }
    // Taken by this request, or by an earlier one whose answer was lost, for its own amount.
    const last = row.capturedAmount === null || accepted;
    const taken =
      state.state === "captured" && (state.amountMinor !== null || !last)
        ? takenOf(row, state)
        : asked;
    const collecting = state.state === "collecting";
    const id = await recordTaken(row, taken, { reason, userId: input.userId, collecting });
    // Nothing is invoiced before the card was charged.
    const capturePaymentId = collecting ? null : (id ?? null);
    return { ok: true, capturePaymentId, amountCapturedMinor: taken };
  } catch (error) {
    logFailure(row, "capture", error);
    return { ok: false, error: refusalOf(error) ?? "errors.stripe.captureFailed" };
  }
}

/** Gives a hold up: the customer's card is free of it. */
export async function releaseProcessorHold(
  row: DepositRow,
  { userId }: { userId: string | null },
): Promise<DepositReleaseResult> {
  try {
    const acted = await whileClaimed(row, () => actOnHold(row, "release"));
    if (!acted) return { ok: false, error: "errors.stripe.releaseFailed" };
    if (acted.state.state === "captured" || acted.state.state === "collecting") {
      await recordFound(row, acted.state);
      return { ok: false, error: "errors.stripe.releaseFailed" };
    }
    await recordReleased(row, { accepted: acted.state.state === "held", userId });
    return { ok: true, amount: Number(row.amount) };
  } catch (error) {
    logFailure(row, "release", error);
    return { ok: false, error: refusalOf(error) ?? "errors.stripe.releaseFailed" };
  }
}

/**
 * What became of a hold nobody asked about: past its date, taken or released on the
 * processor's own site. One whose release is owed is released again. Returns whether it is
 * over.
 */
export async function settleDepositHold(row: DepositRow): Promise<boolean> {
  const settled = await whileClaimed(row, async () => {
    const { state } = row.releaseOwedAt
      ? await actOnHold(row, "release")
      : { state: await askHold(row, (holds, call) => holds.read(...call)) };
    if (state.state === "released") await recordReleased(row);
    if (state.state === "captured" || state.state === "collecting") await recordFound(row, state);
    return state.state !== "held";
  });
  // Looked at: the pass takes the others first.
  if (!settled) {
    await db.update(payments).set({ updatedAt: new Date() }).where(eq(payments.id, row.id));
  }
  return settled ?? false;
}

/**
 * What the processor got of a deposit it charges later, once it is done: the capture is
 * `completed` with that amount, which may be less than what was asked, or `failed` when the
 * card gave nothing. Returns whether it is over.
 */
export async function settleDepositCapture(capture: DepositRow): Promise<boolean> {
  const [hold] = await readDepositRows(
    and(
      eq(payments.reservationId, capture.reservationId),
      eq(payments.type, "deposit_hold"),
      eq(payments.processor, capture.processor),
      eq(payments.processorPaymentId, capture.processorPaymentId ?? ""),
    ),
  );
  const state = hold && (await askHold(hold, (holds, call) => holds.read(...call)));
  const over = state?.state === "captured" || state?.state === "released";
  if (!over) {
    await db.update(payments).set({ updatedAt: new Date() }).where(eq(payments.id, capture.id));
    return false;
  }
  const taken = state.state === "captured" ? (state.amountMinor ?? capture.grossMinor ?? 0) : 0;
  const currency = currencyOf(capture);
  const amount = storedAmount(taken, currency);
  const written = await writeUnderLock(capture, async ({ tx, now, log: line }) => {
    const [{ affectedRows }] = await tx
      .update(payments)
      .set({
        // A failed one keeps what was asked, to be read as such.
        ...(taken > 0 ? { amount, grossMinor: taken, paidAt: now } : {}),
        status: taken > 0 ? "completed" : "failed",
        updatedAt: now,
      })
      .where(and(eq(payments.id, capture.id), eq(payments.status, "pending")));
    if (affectedRows === 0) return false;
    await tx
      .update(payments)
      .set({ capturedAmount: amount, updatedAt: now })
      .where(eq(payments.id, hold.id));
    if (taken === 0) {
      // Nothing was kept, and nothing is left to keep.
      await tx
        .update(reservations)
        .set({ depositStatus: "released", updatedAt: now })
        .where(eq(reservations.id, capture.reservationId));
    }
    await line(taken > 0 ? "payment_received" : "deposit_released", {
      ...lineOf(capture),
      type: "deposit_capture",
      amount: taken > 0 ? Number(amount) : Number(capture.amount),
      asked: Number(capture.amount),
    });
    return true;
  });
  if (written && taken > 0) {
    await tryGenerateInvoiceForPayment(capture.id, "processor_deposit_collected");
  }
  return true;
}

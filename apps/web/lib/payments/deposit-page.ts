import "server-only";

import { formatInTimeZone } from "date-fns-tz";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";

import { currencyMinorOf, fromHundredths, hundredthsOf } from "@louez/api/services/payment-amount";
import { readDepositBalance } from "@louez/api/services/deposit-returns";
import {
  markReservation,
  payments,
  reservations,
  runReservationOnlyChange,
  type Transaction,
} from "@louez/db";
import { collectableMinor, isDepositHeld } from "@louez/payments/collector";
import { PROCESSOR_MANIFESTS, type ProcessorKey } from "@louez/payments/manifests";
import type { StoreSettings } from "@louez/types";

import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";

import {
  type DepositRow,
  openDepositPage as pageStillOpen,
  readDepositRows,
  storedAmount,
  writeUnderLock,
} from "./deposit-rows";
import { openProcessorCheckout, readProcessorCheckout } from "./processor-checkout";
import type { PageState } from "./read-page";

/**
 * The page where a customer leaves the deposit, on the processor that takes the store's
 * deposits. It keeps the amount on their card where the processor can, and takes it
 * otherwise, to be given back (`ProcessorManifest.deposit`). A reservation has one open page
 * at the most: asked again, the customer goes back to it.
 */

/** The reservations a deposit is left for: asked, booked or under way. */
const DEPOSIT_STATUSES: ReadonlySet<string> = new Set(["pending", "confirmed", "ongoing"]);
const CLOSED_STATUSES: ReadonlySet<string> = new Set(["cancelled", "rejected", "declined"]);

export type DepositPageRefusal =
  /** The deposit is already held, or received. */
  | "already_left"
  /** The reservation asks for none, or takes none any more. */
  | "not_due"
  /** Another page may still be paid: the next try asks again. */
  | "busy";

export type DepositPageResult =
  | { ok: true; url: string }
  | { ok: false; refusal: DepositPageRefusal };

interface DepositPageInput {
  store: { id: string; settings: Pick<StoreSettings, "currency" | "timezone"> | null };
  processor: ProcessorKey;
  reservation: { id: string; number: string };
  customer: { email: string; name: string; phone: string | null };
  /** Named with the payment it brings back. */
  returnUrlOf: (paymentId: string) => Promise<string>;
  cancelUrl: string;
  locale: string | undefined;
}

/** What is still to leave of the deposit, and the pages already opened for it, under the lock. */
async function readDue(
  tx: Transaction,
  { store, processor, reservation }: DepositPageInput,
): Promise<
  | { due: false; refusal: DepositPageRefusal }
  | {
      due: true;
      amountMinor: number;
      currency: string;
      rental: { from: string; to: string };
      pages: DepositRow[];
    }
> {
  const [row] = await tx
    .select({
      status: reservations.status,
      archivedAt: reservations.archivedAt,
      isTest: reservations.isTest,
      currency: reservations.currency,
      depositAmount: reservations.depositAmount,
      depositStatus: reservations.depositStatus,
      startDate: reservations.startDate,
      endDate: reservations.endDate,
    })
    .from(reservations)
    .where(and(eq(reservations.id, reservation.id), eq(reservations.storeId, store.id)));
  if (!row || row.archivedAt || row.isTest || !DEPOSIT_STATUSES.has(row.status)) {
    return { due: false, refusal: "not_due" };
  }
  if (row.depositStatus === "authorized" || row.depositStatus === "captured") {
    return { due: false, refusal: "already_left" };
  }
  const currency = reservationCurrency(row.currency, store.settings);
  const asked = hundredthsOf(row.depositAmount);
  if (!(asked > 0)) return { due: false, refusal: "not_due" };
  // A part received at the counter is not asked again.
  const { returnable } = await readDepositBalance(tx, { id: reservation.id, currency });
  if (returnable >= asked) return { due: false, refusal: "already_left" };
  const amountMinor = collectableMinor(
    { kind: "processor", processor },
    currencyMinorOf(fromHundredths(asked - returnable), currency),
    currency,
  );
  if (amountMinor <= 0) return { due: false, refusal: "not_due" };
  const pages = await readDepositRows(
    and(eq(payments.reservationId, reservation.id), pageStillOpen),
    { executor: tx },
  );
  const day = (date: Date) =>
    formatInTimeZone(date, store.settings?.timezone || "UTC", "yyyy-MM-dd");
  const rental = { from: day(row.startDate), to: day(row.endDate) };
  return { due: true, amountMinor, currency, rental, pages };
}

const readRow = (row: DepositRow, options: { close?: boolean; take?: boolean }) =>
  row.sessionId
    ? readProcessorCheckout(
        { storeId: row.storeId, processor: row.processor, sessionId: row.sessionId },
        options,
      )
    : null;

export async function openDepositPage(input: DepositPageInput): Promise<DepositPageResult> {
  const { store, processor, reservation } = input;
  const scope = { reservationId: reservation.id, storeId: store.id };
  const read = () => runReservationOnlyChange(scope, (tx) => readDue(tx, input));
  const deposit = await read();
  if (!deposit.due) return { ok: false, refusal: deposit.refusal };
  const { amountMinor, currency } = deposit;
  const amount = storedAmount(amountMinor, currency);

  for (const row of deposit.pages) {
    let page = await readRow(row, { take: row.status === "pending" });
    if (page?.state === "open") {
      const same =
        row.processor === processor && row.amount === amount && row.currency === currency;
      if (same && page.url) return { ok: true, url: page.url };
      page = await readRow(row, { close: true });
    }
    if (!page || page.state === "open") return { ok: false, refusal: "busy" };
    await recordDepositPage(row, page);
    if (page.state !== "closed") return { ok: false, refusal: "already_left" };
  }

  const paymentId = nanoid();
  const opened = await openProcessorCheckout({
    storeId: store.id,
    processor,
    paymentId,
    amountMinor,
    currency,
    description: `Deposit #${reservation.number}`,
    customer: input.customer,
    returnUrl: await input.returnUrlOf(paymentId),
    cancelUrl: input.cancelUrl,
    locale: input.locale,
    hold: isDepositHeld(PROCESSOR_MANIFESTS[processor].deposit),
    rental: deposit.rental,
  });
  const discard = () =>
    readProcessorCheckout(
      { storeId: store.id, processor, sessionId: opened.sessionId },
      { close: true },
    );

  // The page is given out only once its row is there to know it by.
  let refusal: DepositPageRefusal | null;
  try {
    refusal = await runReservationOnlyChange(scope, async (tx) => {
      const now = await readDue(tx, input);
      if (!now.due) return now.refusal;
      if (now.pages.length > 0 || now.amountMinor !== amountMinor) return "busy";
      const createdAt = new Date();
      await tx.insert(payments).values({
        id: paymentId,
        reservationId: reservation.id,
        amount,
        type: "deposit",
        method: "online",
        status: "pending",
        processor,
        checkoutSessionId: opened.sessionId,
        origin: "deposit",
        currency,
        createdAt,
        updatedAt: createdAt,
      });
      await markReservation(tx, { id: reservation.id, storeId: store.id });
      return null;
    });
  } catch (error) {
    await discard();
    throw error;
  }
  if (refusal !== null) {
    await discard();
    return { ok: false, refusal };
  }
  return { ok: true, url: opened.url };
}

/**
 * Writes what became of a deposit's page. A deposit blocked on a card when the reservation
 * already holds one, or takes none any more, is owed back at once: the pass over the holds
 * releases it (`settleDepositHold`).
 */
async function recordDepositPage(row: DepositRow, page: PageState): Promise<void> {
  if (page.state === "open") return;
  await writeUnderLock(row, async ({ tx, now, reservation, log }) => {
    const settle = async (values: Partial<typeof payments.$inferInsert>): Promise<boolean> => {
      const [{ affectedRows }] = await tx
        .update(payments)
        .set({ ...values, sessionSettledAt: now, updatedAt: now })
        .where(
          and(
            eq(payments.id, row.id),
            eq(payments.type, "deposit"),
            inArray(payments.status, ["pending", "cancelled"]),
            isNull(payments.sessionSettledAt),
          ),
        );
      return affectedRows > 0;
    };

    if (page.state === "closed") {
      await settle({ status: "cancelled" });
      return;
    }
    const taken = page.state === "paid" ? page.payment : page.hold;
    const amount = storedAmount(taken.amountMinor, taken.currency);
    const facts = {
      processorPaymentId: taken.id,
      amount,
      currency: taken.currency,
      grossMinor: taken.amountMinor,
      // A deposit is never insured rental money.
      insuranceShareMinor: 0,
    };
    const line = {
      amount: Number(amount),
      currency: taken.currency,
      processor: row.processor,
      processorPaymentId: taken.id,
    };
    if (page.state === "paid") {
      const paidAt = page.payment.paidAt ?? now;
      if (await settle({ ...facts, status: "completed", paidAt })) {
        await log("payment_received", { ...line, type: "deposit" });
      }
      return;
    }
    const { expiresAt } = page.hold;
    const unwanted =
      reservation.depositStatus === "authorized" ||
      reservation.depositStatus === "captured" ||
      CLOSED_STATUSES.has(reservation.status);
    const written = await settle({
      ...facts,
      type: "deposit_hold",
      status: "authorized",
      authorizationExpiresAt: expiresAt,
      releaseOwedAt: unwanted ? now : null,
    });
    if (!written || unwanted) return;
    await tx
      .update(reservations)
      .set({
        depositStatus: "authorized",
        depositAuthorizationExpiresAt: expiresAt,
        updatedAt: now,
      })
      .where(eq(reservations.id, row.reservationId));
    await log("deposit_authorized", { ...line, expiresAt: expiresAt.toISOString() });
  });
}

export type DepositPageOutcome = "held" | "paid" | "closed" | "open";

/**
 * One page, read at its processor and recorded. With `close`, or past its lifetime
 * (`overdue`), a page still open is closed first. Before, what the customer agreed to is
 * taken, or blocked, for a processor that waits for Louez to ask.
 */
export async function settleDepositPage(
  row: DepositRow,
  { close = false }: { close?: boolean } = {},
): Promise<DepositPageOutcome> {
  const page = await readRow(row, { close, take: row.status === "pending" });
  if (!page || page.state === "open") return "open";
  await recordDepositPage(row, page);
  return page.state;
}

/** The customer comes back from the page of this payment; null when it is no deposit's. */
export async function settleReturnedDeposit(
  storeId: string,
  reservationId: string,
  paymentId: string,
): Promise<DepositPageOutcome | null> {
  const [row] = await readDepositRows(
    and(
      eq(payments.id, paymentId),
      eq(payments.reservationId, reservationId),
      eq(reservations.storeId, storeId),
      eq(payments.origin, "deposit"),
    ),
  );
  if (!row || row.refundOfPaymentId) return null;
  // Already recorded by the processor's event, or by the pass.
  if (row.type === "deposit_hold") return "held";
  if (row.type !== "deposit") return null;
  return row.status === "completed" ? "paid" : settleDepositPage(row);
}

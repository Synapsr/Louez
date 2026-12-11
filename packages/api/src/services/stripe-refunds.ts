import { and, asc, eq, sql } from "drizzle-orm";

import {
  type Database,
  type DatabaseOnConnection,
  type Transaction,
  apiHandoffs,
  db,
  paymentRefundOperations,
  users,
} from "@louez/db";

import {
  type GetRefundInput,
  REFUND_REPEAT_WINDOW_MINUTES,
  type PreviewRefundInput,
  type PreviewRefundOutput,
  type RefundPaymentInput,
  type RefundPaymentOutput,
  stripeRefundErrors,
} from "../contracts/stripe-refunds";
import type {
  StripeRefundAccount,
  StripeRefundBalance,
  StripeRefundRefusal,
  StripeRefundRequest,
  StripeRefundView,
  StripeRefundsPort,
} from "../platform/ports";
import { recordOperationTarget } from "../platform/operations";
import { refundOnlinePresentation } from "./approval-presentations";
import { onlineRefundStatus } from "./reservation-refunds";
import { currencyFit, currencyMinorOf, decimalOfMinor, paymentAmount } from "./payment-amount";
import {
  type Outcome,
  type PaymentWriteCaller,
  moneyIn,
  outcomeValue,
  refused,
  reservationLockOutcome,
  storePayment,
  unconfirmed,
} from "./payment-records";
import { type ConnectAccountViewer, getConnectAccountAccess } from "./stripe-connect";

/**
 * The refund of a payment taken online, through Stripe, back to the means that paid it
 * (`dashboard.payments.refund`, `refund_payment`; docs/domain/reservation-invariants.md,
 * M9). A person's approval is always asked, for exactly this payment and this amount;
 * the refund is the app's durable operation (`ApiPorts.stripeRefunds`): one approval
 * gives one refund at most, and its outcome can always be read (`getOnlineRefund`).
 *
 * Refused, before anything is asked, for what would be refused whatever anyone answers:
 * the amount, a payment the store does not have or took by hand, one not settled,
 * disputed, a refund row or a hold, a charge on several reservations, and an amount past
 * what the charge can still give back. The approval binds the payment, the amount, the
 * charge and the account, and the charge's state (the payment's status and gross, the
 * refunds that stand on it, the open operations, the disputes ever opened on it): a
 * refund or a dispute landing in between ends it (`state_changed`). The approval is
 * spent only with the operation it gives: a refusal after it was consumed is thrown in
 * the transaction, which rolls the consumption back. The operation is the call's target
 * (`recordOperationTarget`): a key whose answer was lost after the commit is answered
 * with the refund as it is now (`recoverOnlineRefund`). Once the operation is recorded
 * the answer is always the operation's state: `pending` when Stripe has not given the
 * outcome, never an error.
 *
 * The store's Stripe balance refuses too, before anything is asked or an approval consumed
 * (`balanceRefusal`): on an account whose negative balance the platform covers, a refund
 * past what the balance still covers once the account's refunds in flight are counted
 * (`readCoverableBalance`). Such an account's refunds in one currency are admitted one at a
 * time (`StripeRefundsPort.aloneOnAccount`), from a read of its refunds in flight, then of
 * its balance at Stripe, to the commit of the operation, all on the lock's own connection;
 * the next one counts this one in flight. An approval is asked once the lock is released.
 */

/** Who refunds: the store, the app's service, the confirmation, and who asks. */
export interface StripeRefundCaller extends PaymentWriteCaller<StripeRefundsPort> {
  requestedBy: { userId: string | null; credentialId: string | null };
  /** Who sees the account's balance in a refusal (`getConnectAccountAccess`); null: nobody. */
  viewer: ConnectAccountViewer | null;
  /** The approval this call carries out, as presented; null when none is. */
  approvalId: string | null;
  /**
   * A person refunding from the dashboard, whom no approval stops: one unresolved refund
   * per payment, and a refund of the same amount again only once confirmed
   * (`dashboardRefundRefusal`). False for a key, an agent and the assistant.
   */
  dashboard: boolean;
}

/** The operations Louez has no outcome for yet: still to be sent, or awaiting Stripe's account of the charge. */
const UNRESOLVED_OPERATION_STATUSES = new Set(["requested", "unresolved"]);

/** The name a refund's person reads under: theirs, else their e-mail. */
async function personName(tx: Transaction, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const [person] = await tx
    .select({ name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId));
  return person ? person.name?.trim() || person.email : null;
}

/** Who refunded: the person who approved an agent's refund, else the one who asked it. */
async function refundedBy(
  tx: Transaction,
  storeId: string,
  operation: { approvalId: string | null; requestedByUserId: string | null },
): Promise<string | null> {
  if (operation.approvalId) {
    const [approval] = await tx
      .select({ userId: apiHandoffs.decidedByUserId })
      .from(apiHandoffs)
      .where(and(eq(apiHandoffs.id, operation.approvalId), eq(apiHandoffs.storeId, storeId)));
    const approver = await personName(tx, approval?.userId ?? null);
    if (approver) return approver;
  }
  return personName(tx, operation.requestedByUserId);
}

/**
 * What stops a person refunding from the dashboard, whom no approval stops, read in the
 * refund's transaction under the reservation's lock, the payment's operations locked: two
 * sessions, tabs or team members cannot both pass. Another refund of the payment Louez
 * has no outcome for yet (asked, or awaiting Stripe's account of the charge) refuses any
 * refund (`REFUND_ALREADY_IN_PROGRESS`); a refund Stripe made and holds pending is made,
 * for Louez, and does not. A refund of the same amount made on the payment, by anyone,
 * in the last minutes and not failed, refuses this one unless it is confirmed
 * (`REFUND_REPEAT_UNCONFIRMED`): a lost answer followed by a retry from any tab. A call
 * whose operation never committed made no refund (its target is recorded with it).
 */
async function dashboardRefundRefusal(
  tx: Transaction,
  input: {
    storeId: string;
    paymentId: string;
    amountMinor: number;
    currency: string;
    confirmRepeat: boolean;
  },
): Promise<Error | null> {
  const o = paymentRefundOperations;
  const operations = await tx
    .select({
      status: o.status,
      amountMinor: o.amountMinor,
      createdAt: o.createdAt,
      recent: sql<number>`${o.createdAt} > NOW() - INTERVAL ${sql.raw(String(REFUND_REPEAT_WINDOW_MINUTES))} MINUTE`,
      approvalId: o.approvalId,
      requestedByUserId: o.requestedByUserId,
    })
    .from(o)
    .where(and(eq(o.paymentId, input.paymentId), eq(o.storeId, input.storeId)))
    .orderBy(asc(o.id))
    .for("update");
  if (operations.some((operation) => UNRESOLVED_OPERATION_STATUSES.has(operation.status))) {
    return stripeRefundErrors.alreadyInProgress();
  }
  if (input.confirmRepeat) return null;
  const repeat = operations
    .filter(
      (operation) =>
        operation.status !== "failed" &&
        Number(operation.recent) === 1 &&
        operation.amountMinor === input.amountMinor,
    )
    .reduce<(typeof operations)[number] | null>(
      (latest, operation) =>
        !latest || operation.createdAt.getTime() >= latest.createdAt.getTime() ? operation : latest,
      null,
    );
  if (!repeat) return null;
  return stripeRefundErrors.repeatUnconfirmed(
    {
      refundedAt: repeat.createdAt.toISOString(),
      by: await refundedBy(tx, input.storeId, repeat),
      amount: decimalOfMinor(repeat.amountMinor, input.currency),
      currency: input.currency,
    },
    (amount) => moneyIn(amount, input.currency),
  );
}

/**
 * What the store's Stripe balance still covers of a new refund. On an account whose
 * negative balance the platform would advance: what Stripe states available, less what
 * the refunds Louez recorded on the account in that currency, and Stripe had not made,
 * will take (`inFlightMinor`). As Stripe states it on any other account, or when it states
 * no figure.
 */
export function coverableBalance(
  balance: StripeRefundBalance | null,
  inFlightMinor: number,
): StripeRefundBalance | null {
  if (!balance?.platformAdvancesNegativeBalance || balance.availableMinor === null) return balance;
  return { ...balance, availableMinor: balance.availableMinor - inFlightMinor };
}

/**
 * The store's balance as a refund is held to it (`coverableBalance`): the account's
 * refunds in flight (`accountInFlight`, whichever payment and reservation they refund),
 * read first, then the account and its balance at Stripe. A refund Stripe makes between
 * the two reads is then counted twice, which can refuse, never let one past the balance;
 * read the other way round, it would be counted in neither. Null when Stripe did not tell
 * which account it is.
 */
export async function readCoverableBalance(
  port: Pick<StripeRefundsPort, "accountInFlight" | "readBalance">,
  executor: Database | DatabaseOnConnection,
  account: StripeRefundAccount,
): Promise<StripeRefundBalance | null> {
  const inFlightMinor = await port.accountInFlight(executor, account);
  return coverableBalance(await readBalanceOrNull(port, account), inFlightMinor);
}

/**
 * What refuses a refund for the store's Stripe balance in the charge's currency, as it
 * still covers refunds (`coverableBalance`; docs/domain/reservation-invariants.md, M9). An
 * account whose negative balance Stripe recovers from the store (Standard) is never refused
 * for it, whatever its balance and whether Stripe told it. An account whose negative
 * balance the platform would advance (Express, Custom, or losses the platform carries) is
 * refused a refund past what the balance covers (`REFUND_EXCEEDS_AVAILABLE_BALANCE`), and
 * any refund while Stripe does not tell that balance (`REFUND_BALANCE_UNAVAILABLE`).
 * Stripe not telling which account it is (`balance` null) refuses as well: an account the
 * platform covers must not pass unchecked while Stripe is down. A refusal past the balance
 * of an account the caller may not see whole (`withheld`) checks the same, and does not
 * tell the balance.
 */
export function balanceRefusal(
  balance: StripeRefundBalance | null,
  amountMinor: number,
  currency: string,
  /** The caller may not see the account's balance (`getConnectAccountAccess`): not told. */
  withheld = false,
): Error | null {
  if (balance === null) return stripeRefundErrors.balanceUnavailable();
  if (!balance.platformAdvancesNegativeBalance) return null;
  if (balance.availableMinor === null) return stripeRefundErrors.balanceUnavailable();
  if (amountMinor <= balance.availableMinor) return null;
  return stripeRefundErrors.exceedsAvailableBalance(
    {
      available: withheld ? null : decimalOfMinor(balance.availableMinor, currency),
      requested: decimalOfMinor(amountMinor, currency),
      currency,
    },
    (amount) => moneyIn(amount, currency),
  );
}

/** A refusal of the app's service, as the API answers it. */
function refusalError(refusal: StripeRefundRefusal, paymentId: string): Error {
  const currency = typeof refusal.currency === "string" ? refusal.currency : "EUR";
  const minor = (key: string) => (typeof refusal[key] === "number" ? (refusal[key] as number) : 0);
  switch (refusal.code) {
    case "PAYMENT_NOT_FOUND":
      return stripeRefundErrors.paymentNotFound(paymentId);
    case "PAYMENT_NOT_REFUNDABLE":
      return refusal.reason === "not_online"
        ? stripeRefundErrors.takenByHand()
        : stripeRefundErrors.notRefundable(String(refusal.reason ?? ""));
    case "PAYMENT_NOT_SETTLED":
      return stripeRefundErrors.notSettled();
    case "REFUND_AMOUNT_INVALID":
    case "REFUND_CURRENCY_MISMATCH":
      return stripeRefundErrors.amountInvalid();
    case "REFUND_CURRENCY_NOT_SUPPORTED":
      return stripeRefundErrors.currencyNotSupported(currency);
    case "PAYMENT_DISPUTED":
      return stripeRefundErrors.disputed();
    case "PAYMENT_CHARGE_SHARED":
      return stripeRefundErrors.chargeShared(String(refusal.message ?? ""));
    case "NO_STRIPE_ACCOUNT":
      return stripeRefundErrors.noStripeAccount();
    case "RESERVATION_ARCHIVED":
      return stripeRefundErrors.reservationArchived();
    case "REFUND_EXCEEDS_REFUNDABLE":
      return stripeRefundErrors.exceedsRefundable(
        {
          paid: decimalOfMinor(minor("paidMinor"), currency),
          refunded: decimalOfMinor(minor("refundedMinor"), currency),
          inFlight: decimalOfMinor(minor("inFlightMinor"), currency),
          refundable: decimalOfMinor(minor("refundableMinor"), currency),
          currency,
        },
        (amount) => moneyIn(amount, currency),
      );
    default:
      // REFUND_APPROVAL_USED: a backstop no correct flow reaches.
      return stripeRefundErrors.notRefundable(refusal.code.toLowerCase());
  }
}

/** The operation as the procedures answer it. */
export function refundAnswer(
  view: StripeRefundView,
  reservation: { number: string },
): Omit<RefundPaymentOutput, "links"> {
  return {
    refund: {
      id: view.id,
      status: onlineRefundStatus(view.status),
      detail:
        view.status === "requested"
          ? "sending"
          : view.status === "unresolved"
            ? "awaiting_provider"
            : view.status === "pending"
              ? "processing"
              : null,
      amount: decimalOfMinor(view.amountMinor, view.currency),
      currency: view.currency,
      reason: view.reason,
      createdAt: view.createdAt.toISOString(),
      stripeRefundId: view.stripeRefundId,
      refundPaymentId: view.refundPaymentId,
      failure:
        view.status === "failed"
          ? { code: view.failureCode ?? "failed", message: view.failureMessage }
          : null,
      creditNote: view.creditNote,
    },
    paymentId: view.paymentId,
    reservationId: view.reservationId,
    number: reservation.number,
  };
}

export async function refundOnlinePayment(
  caller: StripeRefundCaller,
  input: RefundPaymentInput,
): Promise<Omit<RefundPaymentOutput, "links">> {
  const { storeId, port } = caller;
  // Refused whatever anyone answers, before anything is read: the text, and zero and below.
  const text = paymentAmount(input.amount);
  if (!text || text.startsWith("-") || Number(text) <= 0) throw stripeRefundErrors.amountInvalid();
  const found = await storePayment(db, storeId, input.paymentId);
  if (!found) throw stripeRefundErrors.paymentNotFound(input.paymentId);
  if (found.method !== "stripe") throw stripeRefundErrors.takenByHand();

  // The charge at Stripe, before any lock: its currency is the refund's.
  let read: Awaited<ReturnType<StripeRefundsPort["readCharge"]>>;
  try {
    read = await port.readCharge({ storeId, paymentId: input.paymentId });
  } catch {
    throw stripeRefundErrors.stripeUnavailable();
  }
  if (!read.ok) throw refusalError(read.refusal, input.paymentId);
  const { charge } = read;
  const currency = charge.currency;
  const fit = currencyFit(text, currency);
  if (fit === "currency_unsupported") throw stripeRefundErrors.currencyNotSupported(currency);
  if (fit === "too_precise") throw stripeRefundErrors.amountInvalid();
  const amountMinor = currencyMinorOf(text, currency);
  const amount = decimalOfMinor(amountMinor, currency);
  const request: StripeRefundRequest = {
    storeId,
    paymentId: input.paymentId,
    amountMinor,
    currency,
    reason: input.reason ?? "requested_by_customer",
    notes: input.notes?.trim() || null,
    charge,
  };
  const account = { accountId: charge.accountId, currency };
  // The account's balance is the whole account's: a refusal tells it only to a caller who
  // manages every store sharing the account.
  const balanceWithheld =
    (await getConnectAccountAccess({
      storeId,
      accountId: charge.accountId,
      viewer: caller.viewer,
    })) !== "full";

  // Every check, the approval, and the operation recorded, in one transaction under the
  // reservation's lock (on `lockedDb`, the account lock's connection, when given), held to
  // the store's balance as it covers refunds (`held`).
  const admit = (
    held: StripeRefundBalance | null,
    lockedDb?: DatabaseOnConnection,
  ): Promise<Outcome<{ operationId: string; effectIds: readonly string[] }>> =>
    reservationLockOutcome(
      storeId,
      found.reservationId,
      async (tx) => {
        if (caller.dashboard) {
          const blocked = await dashboardRefundRefusal(tx, {
            storeId,
            paymentId: found.id,
            amountMinor,
            currency,
            confirmRepeat: input.confirmRepeat === true,
          });
          if (blocked) return refused(blocked);
        }
        const checking = await port.check(tx, request);
        if (!checking.ok) return refused(refusalError(checking.refusal, input.paymentId));
        // Before anything is asked: no approval is created for it, and one being carried out
        // is not consumed, so it stays approved and nothing leaves the store.
        const short = balanceRefusal(held, amountMinor, currency, balanceWithheld);
        if (short) return refused(short);
        const { checked } = checking;
        const left = checked.ceiling.refundableMinor - amountMinor;
        // What the payment took, before any refund: its row's amount is what it keeps now.
        const paid = decimalOfMinor(checked.ceiling.paidMinor, currency);
        const details = {
          paymentId: found.id,
          reservationId: found.reservationId,
          number: found.number,
          amount,
        };
        const refusal = await caller.confirm(tx, {
          preview: {
            summary: `Refund ${moneyIn(amount, currency)} of the online ${found.type} payment of ${moneyIn(paid, currency)} on reservation #${found.number} to ${charge.card ? `the ${charge.card.brand} card ending ${charge.card.last4}` : "the means that paid"}.`,
            details: {
              ...details,
              currency,
              reason: request.reason,
              payment: { type: found.type, amount: paid, method: found.method },
              alreadyRefunded: decimalOfMinor(checked.ceiling.refundedMinor, currency),
              refundableAfter: decimalOfMinor(left, currency),
              ...(request.notes ? { notes: request.notes } : {}),
            },
          },
          // What the refund is about, and the charge's state it was judged on.
          state: {
            refund: {
              amountMinor,
              currency,
              accountId: checked.accountId,
              chargeId: checked.chargeId,
              reason: request.reason,
            },
            payment: {
              id: found.id,
              reservationId: checked.reservationId,
              status: checked.paymentStatus,
              grossMinor: checked.grossMinor,
            },
            refunds: checked.refunds,
            openOperations: checked.openOperations,
            disputes: checked.disputes,
          },
          presentation: refundOnlinePresentation(
            { ...details, reason: request.reason },
            {
              type: found.type,
              amount: paid,
              method: found.method,
              currency,
              paidAt: found.paidAt ?? found.createdAt,
              refunded: decimalOfMinor(checked.ceiling.refundedMinor, currency),
              refundableAfter: decimalOfMinor(left, currency),
              card: charge.card ?? null,
            },
          ),
        });
        if (refusal) return unconfirmed(refusal);

        const requested = await port.request(tx, {
          ...request,
          approvalId: caller.approvalId,
          requestedBy: caller.requestedBy,
        });
        // The approval was consumed above: a refusal now is thrown, so the transaction rolls
        // the consumption back with it and the approval stays approved. Only what is read
        // unlocked can refuse here (a dispute the webhook committed since the check); the
        // approval binds it, so a later call ends the approval `state_changed` once it is
        // no longer refused for it.
        if (!requested.ok) throw refusalError(requested.refusal, input.paymentId);
        // A key whose answer is lost after the commit is answered with this refund.
        await recordOperationTarget(tx, requested.operationId);
        return {
          ok: true,
          value: { operationId: requested.operationId, effectIds: requested.effectIds },
        };
      },
      lockedDb,
    );

  // The store's Stripe account and balance, before any lock too; null when Stripe did not
  // tell which account it is.
  const balance = await readBalanceOrNull(port, charge);
  let outcome: Awaited<ReturnType<typeof admit>>;
  if (balance?.platformAdvancesNegativeBalance) {
    // Alone among the account's refunds in that currency, on the lock's own connection,
    // from what they hold in flight and the balance read again to the commit: the next
    // one, let in once this one committed, counts it in flight until Stripe made it, and
    // Stripe's own figure counts it from then.
    const alone = await port.aloneOnAccount(account, async (lockedDb) =>
      admit(await readCoverableBalance(port, lockedDb, account), lockedDb),
    );
    if (!alone.ran) throw stripeRefundErrors.balanceUnavailable();
    outcome = alone.value;
  } else {
    outcome = await admit(balance);
  }
  // The lock released: an approval to ask is asked now, on the pool.
  const recorded = await outcomeValue(outcome);

  // Committed: from here the answer is the operation's state, never an error.
  await port.attempt(recorded.effectIds);
  let view: StripeRefundView | null = null;
  try {
    view = await port.get({
      storeId,
      paymentId: found.id,
      operationId: recorded.operationId,
      reconcile: false,
    });
  } catch {
    view = null;
  }
  return refundAnswer(
    view ?? {
      id: recorded.operationId,
      status: "requested",
      paymentId: found.id,
      reservationId: found.reservationId,
      amountMinor,
      currency,
      reason: request.reason,
      createdAt: new Date(),
      stripeRefundId: null,
      refundPaymentId: null,
      failureCode: null,
      failureMessage: null,
      creditNote: { status: "pending", number: null, needsCorrection: false },
    },
    found,
  );
}

/** The store's Stripe account and balance; null when Stripe did not tell which account it is. */
async function readBalanceOrNull(
  port: Pick<StripeRefundsPort, "readBalance">,
  charge: { accountId: string; currency: string },
): Promise<StripeRefundBalance | null> {
  try {
    return await port.readBalance(charge);
  } catch {
    return null;
  }
}

/**
 * What a payment taken online could give back now, for a person about to refund it from
 * the dashboard: the payment, the card that paid, what was paid, refunded and is still
 * refundable, whether a credit note follows, and the store's Stripe account and what its
 * balance still covers in the payment's currency (`readCoverableBalance`; null when Stripe did
 * not tell which account it is), which the dialog holds the refund to as `balanceRefusal`
 * does. The balance is withheld from a person who may not see the account whole
 * (`getConnectAccountAccess`: another store they do not manage shares it): the refund
 * still checks it. Read without a lock, writing nothing; refused, as the refund would be
 * whatever its amount, with the refund's own errors. The refund reads and checks
 * everything again, under the reservation's lock.
 */
export async function previewOnlineRefund(
  caller: { storeId: string; viewer: ConnectAccountViewer | null; port: StripeRefundsPort },
  input: PreviewRefundInput,
): Promise<PreviewRefundOutput> {
  const { storeId, port } = caller;
  const found = await storePayment(db, storeId, input.paymentId);
  if (!found) throw stripeRefundErrors.paymentNotFound(input.paymentId);
  if (found.method !== "stripe") throw stripeRefundErrors.takenByHand();
  let read: Awaited<ReturnType<StripeRefundsPort["preview"]>>;
  try {
    read = await port.preview({ storeId, paymentId: found.id });
  } catch {
    throw stripeRefundErrors.stripeUnavailable();
  }
  if (!read.ok) throw refusalError(read.refusal, input.paymentId);
  const { currency, card, ceiling, creditNote, accountId } = read.preview;
  const [stripeBalance, access] = await Promise.all([
    readCoverableBalance(port, db, { accountId, currency }),
    getConnectAccountAccess({ storeId, accountId, viewer: caller.viewer }),
  ]);
  const withheld = access !== "full";
  return {
    paymentId: found.id,
    reservationId: found.reservationId,
    number: found.number,
    type: found.type,
    paidAt: (found.paidAt ?? found.createdAt).toISOString(),
    currency,
    paid: decimalOfMinor(ceiling.paidMinor, currency),
    refunded: decimalOfMinor(ceiling.refundedMinor, currency),
    inFlight: decimalOfMinor(ceiling.inFlightMinor, currency),
    refundable: decimalOfMinor(ceiling.refundableMinor, currency),
    card,
    creditNote,
    stripeBalance: stripeBalance && {
      available:
        withheld || stripeBalance.availableMinor === null
          ? null
          : decimalOfMinor(stripeBalance.availableMinor, currency),
      platformAdvancesNegativeBalance: stripeBalance.platformAdvancesNegativeBalance,
      withheld,
    },
  };
}

/**
 * The refund a call recorded, as it is now, for its key whose answer was lost after the
 * commit (`meta.recoverUnknown`): read, never settled, never sent again.
 */
export async function recoverOnlineRefund(
  caller: { storeId: string; port: StripeRefundsPort },
  operationId: string,
): Promise<Omit<RefundPaymentOutput, "links">> {
  const view = await caller.port.get({
    storeId: caller.storeId,
    paymentId: null,
    operationId,
    reconcile: false,
  });
  if (!view) throw new Error("The refund an operation recorded is gone.");
  const found = await storePayment(db, caller.storeId, view.paymentId);
  if (!found) throw new Error("The payment an operation refunded is gone.");
  return refundAnswer(view, found);
}

/**
 * The store's refund of that id on that payment, as it stands. An open one is first
 * given one bounded attempt to settle, under the operation's own rules. A refund made in
 * Stripe's own dashboard has no operation: not found here.
 */
export async function getOnlineRefund(
  caller: { storeId: string; port: StripeRefundsPort },
  input: GetRefundInput,
): Promise<Omit<RefundPaymentOutput, "links">> {
  const found = await storePayment(db, caller.storeId, input.paymentId);
  if (!found) throw stripeRefundErrors.paymentNotFound(input.paymentId);
  const view = await caller.port.get({
    storeId: caller.storeId,
    paymentId: found.id,
    operationId: input.refundId,
    reconcile: true,
  });
  if (!view) throw stripeRefundErrors.refundNotFound(input.refundId);
  return refundAnswer(view, found);
}

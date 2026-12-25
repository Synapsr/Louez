import {
  ConsumableStockError,
  assertStoreCanTakeReservations,
  canTransitionReservationStatus,
  changeReservationStatus,
  checkReservationConsumables,
  readReservationStockDemand,
  reservationStatusStockAction,
  getAllowedReservationStatusTransitions,
  isFeeVoidingReservationStatus,
  isReservationChangeBusyError,
  isStoreNotAcceptingReservationsError,
  payments,
  requiresReservationGate,
  reservationItems,
  reservations,
  runReservationChange,
  customers,
  stores,
  type ReservationActor,
  type ReservationBillingEffect,
  type ReservationStatus,
  type Transaction,
} from "@louez/db";
import {
  STORE_NOT_ACCEPTING_RESERVATIONS_ERROR,
  withCustomerNotificationDefaults,
  type CustomerNotificationSettings,
} from "@louez/types";
import {
  evaluateReservationRules,
  getRentalPaid,
  getSettledPaymentAmount,
  isReservationCatchUp,
  normalizeCurrency,
} from "@louez/utils";
import { and, asc, eq } from "drizzle-orm";

import { lateFeeErrors } from "../contracts/late-fees";
import {
  describeShortfallLine,
  reservationErrors,
  type CapacityShortfall,
  type StatusChangeOutput,
} from "../contracts/reservations";
import type { Credential, Transport } from "../platform/actor";
import { raiseConfirmation, type ConfirmationRefusal } from "../platform/confirmation";
import { sha256, stableStringify } from "../platform/hash";
import { amendEffectPayload, enqueueEffects, supersedeEffects } from "../platform/effects";
import { enqueueRentalSessionsExpiry } from "./rental-sessions";
import type { ApiEvent, ApiEventStore, ApiPorts } from "../platform/ports";
import type { ApprovalPresentation } from "./approval-display";
import { confirmOverridePresentation } from "./approval-presentations";
import { resolveDateChangeRequests } from "./date-change-requests";
import type { LateFeeRequest } from "./late-fee";
import {
  closeLateFeeRequests,
  decideReturnLateFee,
  describeLateFee,
  lateFeeChargeOf,
  lateFeeConfirmationOf,
  writeReturnLateFee,
  type LateFeeConfirmation,
  type ReturnLateFee,
} from "./late-fee-records";
import {
  CUSTOMER_STATUS_NOTIFICATION,
  SUPERSEDED_CUSTOMER_MESSAGES,
  buildStatusChangeEffects,
  customerMessageKeyPrefix,
  type CustomerStatusMessage,
  type StatusChangeSnapshot,
} from "./reservation-effects";
import { readMissingInspection } from "./reservation-inspection";
import { readContractState } from "./signed-documents";
import { validateReservationContract } from "./reservation-contract-validation";
import { recordTestReservationEvent, testReservationAnalytics } from "./test-reservations";
import {
  ReservationCapacityShortfallError,
  ReservationInventoryError,
  ReservationTurnoverBufferShortfallError,
  ReservationUnitConflictError,
  checkStoreConfirmationInventory,
  stockDemandOf,
  type StockDemandLine,
} from "./reservation-inventory";

/**
 * A reservation status change the store asks for, from the dashboard's
 * status menu and cancel button, the API and agents: the transaction, its
 * confirmation, and its effects. The customer is told of an acceptance, a
 * rejection and a cancellation, on the channels the store's customer
 * notification settings give each; a cancellation the customer makes from
 * the online store never comes here.
 *
 * Lock order (docs/code-review/04-data-layer.md, DL-12): the owner entry
 * `runReservationChange` (packages/db) locks the reservation's products by
 * id, then the reservation, before any check, in a READ COMMITTED
 * transaction, so every read sees what committed before its lock. A product
 * added to the reservation while the change waited for the reservation, or a
 * lost deadlock, rolls the transaction back and starts it over, up to three
 * runs, then this answers RESERVATION_BUSY.
 */

/** Who changes the status, on which store, and where the effects go. */
export interface StatusChangeCaller {
  storeId: string;
  /** The signed-in user, recorded on the activity row. */
  userId: string | null;
  /**
   * The key or grant the call came with, recorded on a confirmation that
   * books over the stock or confirms past the turnover buffer.
   */
  credential: Pick<Credential, "kind" | "id">;
  transport: Transport;
  /** May read customers: the preview then names the customer. */
  customers: boolean;
  store: ApiEventStore;
  ports: Pick<
    ApiPorts,
    | "afterCommit"
    | "runReservationEffects"
    | "insurance"
    | "dispatchEffects"
    | "emailConfigured"
    | "smsConfigured"
  >;
}

/** What a status change will do, under its locks, for its confirmation. */
export interface StatusChangePreview {
  summary: string;
  reservation: {
    id: string;
    number: string;
    from: ReservationStatus;
    to: ReservationStatus;
    startDate: string;
    endDate: string;
    totalAmount: string;
    currency: string;
  };
  /** Null when the caller may not read customers. */
  customer: { name: string; email: string } | null;
  /**
   * The messages the customer gets: which, on which channel, and, when the
   * caller may read customers, the address or number it goes to.
   */
  messages: Array<{ message: CustomerStatusMessage; channel: "email" | "sms"; to?: string }>;
  /**
   * The messages owed to the customer that cannot go out, and why: an e-mail
   * on an instance with no e-mail service (`email_not_configured`), an SMS on
   * one with no SMS provider (`sms_not_configured`). Each is
   * still queued, given up at once by its sender, and listed in the store's
   * inbox (`message_not_sent`), so the store tells the customer itself.
   * Absent when every message goes, so the binding of such a preview is
   * what it was before the field.
   */
  messagesNotSent?: StatusChangeOutput["messagesNotSent"];
  /** The items leave the stock for these dates (a request or a quote is confirmed). */
  reducesAvailability: boolean;
  /**
   * A confirmation sent with `allowOverbooking`: the lines it books over the
   * stock, as the check under the locks found them (none when the stock
   * covers it). The confirmation binds them: a shortfall that grew since the
   * preview voids its token. Null without the flag.
   */
  overbooking: { shortfalls: CapacityShortfall[] } | null;
  /**
   * A confirmation sent with `overrideTurnoverBuffer`: the lines that fit the
   * stock but not the turnover buffer, confirmed past it, as the check under
   * the locks found them (none when the buffer stops none), and the buffer
   * they were checked with. The confirmation binds them, as it binds
   * `overbooking`. Null without the flag.
   */
  turnoverBuffer: { shortfalls: CapacityShortfall[]; turnoverBufferMinutes: number } | null;
  /** For a cancellation: what was paid, and what happens to it. */
  money: {
    rentalPaid: string;
    depositCollected: string;
    depositStatus: string | null;
    /** A cancellation never refunds or releases anything by itself. */
    refundedAutomatically: false;
  } | null;
  /** The insurance contract the change creates or cancels. */
  insuranceContract: "created" | "cancelled" | null;
  /**
   * What a late return charges, or cancels. Absent when nothing is late, so
   * the binding of such a preview is what it was before the field.
   */
  lateFee?: LateFeeConfirmation;
  /**
   * A hash of where the messages go (each channel and its address) and of
   * their language, never shown: the confirmation binds it, so a changed
   * email, phone or language voids the token even when the preview could not
   * show them.
   */
  recipientsHash: string;
  /**
   * The reservation's stock demand as the change takes it, never shown
   * (`stockDemandOf`): per line, the product, the quantity, the variant, the
   * assigned units and a consumable's units. The confirmation binds it, so a
   * line added, removed or changed since the preview voids its token.
   */
  demand: StockDemandLine[];
}

/**
 * Asks the caller to confirm, under the change's locks: null goes on, a
 * refusal stops, raised once the change's transaction is over.
 * `presentation` is what a person reads first, built from the preview
 * itself, for the branches a person approves (a confirmation sent with an
 * override); null for the others.
 */
export type StatusConfirmStep = (
  preview: StatusChangePreview,
  tx: Transaction,
  presentation: ApprovalPresentation | null,
) => Promise<ConfirmationRefusal | null>;

export interface StatusChangeRequest {
  id: string;
  to: ReservationStatus;
  /** Kept only for a rejection. */
  rejectionReason?: string;
  /**
   * For a confirmation that takes stock: book over the returnable stock the
   * check finds short, on purpose (S3). Ignored for any other change.
   */
  allowOverbooking?: boolean;
  /**
   * For a confirmation that takes stock: confirm past the turnover buffer the
   * lines that fit the stock only without it, on purpose (S4). It covers
   * this change only (D5), never a capacity shortfall. Ignored for any other
   * change.
   */
  overrideTurnoverBuffer?: boolean;
  /** For a return: the late fee to charge instead of the rule's, or its cancellation. */
  lateFee?: LateFeeRequest;
  /**
   * For a pickup or a return of a reservation that ended long ago
   * (`isReservationCatchUp`): goes past the inspection and the signature the
   * store requires, on purpose (T8). Only a person in the dashboard; ignored
   * for any other caller, change or date.
   */
  catchUp?: boolean;
}

/** Whether this request closes an old reservation past what the store requires. */
const isCatchUpRequest = (
  caller: StatusChangeCaller,
  request: StatusChangeRequest,
  endDate: Date,
): boolean =>
  request.catchUp === true &&
  caller.credential.kind === "session" &&
  isReservationCatchUp(endDate, new Date());

/**
 * Whether a change needs the caller's confirmation: a message to the customer,
 * less stock, a cancellation, or a late fee charged or cancelled.
 */
export function statusChangeIsSensitive(
  from: ReservationStatus,
  to: ReservationStatus,
  lateFee?: LateFeeConfirmation,
) {
  return to === "cancelled" || to === "rejected" || takesStock(from, to) || lateFee !== undefined;
}

const takesStock = (from: ReservationStatus, to: ReservationStatus) =>
  to === "confirmed" && (from === "pending" || from === "quote");

/** The activity's actor: who asked, as the reservation's history shows it. */
const activityActor = (transport: Transport): ReservationActor =>
  transport === "rpc" ? "store_user" : transport === "mcp" ? "mcp" : "api";

/**
 * Reads what the change and its preview need, under the locks the owner
 * entry took: the reservation's products, then the reservation.
 */
async function readLockedReservation(tx: Transaction, reservationId: string, storeId: string) {
  const [row] = await tx
    .select({
      id: reservations.id,
      number: reservations.number,
      status: reservations.status,
      startDate: reservations.startDate,
      endDate: reservations.endDate,
      totalAmount: reservations.totalAmount,
      currency: reservations.currency,
      depositStatus: reservations.depositStatus,
      tulipInsuranceOptIn: reservations.tulipInsuranceOptIn,
      tulipContractId: reservations.tulipContractId,
      customerId: reservations.customerId,
      subtotalAmount: reservations.subtotalAmount,
      depositAmount: reservations.depositAmount,
      taxRate: reservations.taxRate,
      subtotalExclTax: reservations.subtotalExclTax,
      taxAmount: reservations.taxAmount,
      locale: reservations.locale,
      isTest: reservations.isTest,
      details: {
        discountAmount: reservations.discountAmount,
        deliveryFee: reservations.deliveryFee,
        taxDisplayMode: reservations.taxDisplayMode,
        outboundMethod: reservations.outboundMethod,
        returnMethod: reservations.returnMethod,
        deliveryOption: reservations.deliveryOption,
        deliveryAddress: reservations.deliveryAddress,
        deliveryCity: reservations.deliveryCity,
        deliveryPostalCode: reservations.deliveryPostalCode,
        returnAddress: reservations.returnAddress,
        returnCity: reservations.returnCity,
        returnPostalCode: reservations.returnPostalCode,
        pickupLocationSnapshot: reservations.pickupLocationSnapshot,
        returnLocationSnapshot: reservations.returnLocationSnapshot,
      },
    })
    .from(reservations)
    .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)));
  if (!row) return null;

  // What the preview, its confirmation and the messages all show: read once
  // here, under the locks, and reused, so they cannot disagree. The customer
  // and the store are plain reads (outside the reservation writers' lock
  // order): a change to them after this read shows in the confirmation's
  // binding, never in a message that differs from the preview.
  const [[customer], [store], items] = await Promise.all([
    tx
      .select({
        id: customers.id,
        firstName: customers.firstName,
        lastName: customers.lastName,
        email: customers.email,
        phone: customers.phone,
      })
      .from(customers)
      .where(and(eq(customers.id, row.customerId), eq(customers.storeId, storeId)))
      .limit(1),
    tx
      .select({
        id: stores.id,
        userId: stores.userId,
        name: stores.name,
        slug: stores.slug,
        email: stores.email,
        phone: stores.phone,
        address: stores.address,
        logoUrl: stores.logoUrl,
        darkLogoUrl: stores.darkLogoUrl,
        theme: stores.theme,
        settings: stores.settings,
        emailSettings: stores.emailSettings,
        customerNotificationSettings: stores.customerNotificationSettings,
        cgv: stores.cgv,
      })
      .from(stores)
      .where(eq(stores.id, storeId)),
    tx
      .select({
        quantity: reservationItems.quantity,
        unitPrice: reservationItems.unitPrice,
        totalPrice: reservationItems.totalPrice,
        productSnapshot: reservationItems.productSnapshot,
      })
      .from(reservationItems)
      .where(eq(reservationItems.reservationId, reservationId))
      .orderBy(asc(reservationItems.createdAt), asc(reservationItems.id)),
  ]);
  if (!store) return null;
  const { cgv, ...storeFields } = store;
  const snapshot: StatusChangeSnapshot = {
    reservation: {
      id: row.id,
      number: row.number,
      startDate: row.startDate,
      endDate: row.endDate,
      totalAmount: row.totalAmount,
      subtotalAmount: row.subtotalAmount,
      depositAmount: row.depositAmount,
      taxRate: row.taxRate,
      subtotalExclTax: row.subtotalExclTax,
      taxAmount: row.taxAmount,
      locale: row.locale,
      currency: row.currency,
      details: row.details,
    },
    customer: customer ?? null,
    store: { ...storeFields, hasTerms: Boolean(cgv?.trim()) },
    items: items.map((item) => ({
      name: item.productSnapshot?.name || "Product",
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
      image: item.productSnapshot?.images?.[0] ?? null,
    })),
  };
  return { ...row, customer: customer ?? null, snapshot };
}

type LockedReservation = NonNullable<Awaited<ReturnType<typeof readLockedReservation>>>;

/** The channels a customer message goes out on, as the store's notification settings say. */
function customerMessages(
  settings: CustomerNotificationSettings | null,
  message: CustomerStatusMessage,
  customer: { email: string; phone: string | null },
): StatusChangePreview["messages"] {
  const prefs = withCustomerNotificationDefaults(settings)[CUSTOMER_STATUS_NOTIFICATION[message]];
  if (!prefs.enabled) return [];
  return [
    ...(prefs.email && customer.email ? [{ message, channel: "email" as const }] : []),
    ...(prefs.sms && customer.phone ? [{ message, channel: "sms" as const }] : []),
  ];
}

const money = (amount: number) => (Math.round(amount * 100) / 100).toFixed(2);

/** The message a change sends the customer, if any. */
function customerMessageOf(
  from: ReservationStatus,
  to: ReservationStatus,
): CustomerStatusMessage | null {
  if (takesStock(from, to)) return "request_accepted";
  if (to === "rejected") return "request_rejected";
  if (to === "cancelled") return "reservation_cancelled";
  return null;
}

/**
 * The customer's address on a message's channel, the e-mail or the phone
 * number, as the change's snapshot holds it: the one the outbox sends to,
 * the binding hashes, and the preview and its display show.
 */
const addressOf = (channel: "email" | "sms", locked: Pick<LockedReservation, "snapshot">) => {
  const { customer } = locked.snapshot;
  return (channel === "email" ? customer?.email : customer?.phone) ?? undefined;
};

/** Where each message goes: its channel, and the customer's address on it. */
const recipientsOf = (
  messages: StatusChangePreview["messages"],
  locked: Pick<LockedReservation, "snapshot">,
): Array<{ channel: "email" | "sms"; to: string | undefined }> =>
  messages.map((entry) => ({ channel: entry.channel, to: addressOf(entry.channel, locked) }));

/** Why a channel cannot go, and how the preview names it. */
const NOT_CONFIGURED = {
  email: "email_not_configured",
  sms: "sms_not_configured",
} as const satisfies Record<"email" | "sms", string>;
const CHANNEL_NAMES = { email: "e-mail", sms: "SMS" } as const;

/** Each message as the preview names it. */
const MESSAGE_NAMES: Record<CustomerStatusMessage, string> = {
  request_accepted: "request accepted",
  request_rejected: "request rejected",
  reservation_cancelled: "reservation cancelled",
};

/** The shortfalls a confirmation books over, for its preview's sentence. */
const describeOverbooking = (shortfalls: readonly CapacityShortfall[]) =>
  shortfalls.length === 0
    ? "The stock covers it: nothing is booked over the stock."
    : `The stock cannot cover it, and it is booked over the stock all the same: ${shortfalls
        .map(
          (shortfall) =>
            `${describeShortfallLine(shortfall)}, ${shortfall.requested} asked, ${shortfall.available} free`,
        )
        .join("; ")}. The reservation's history records it.`;

/** The lines a confirmation takes past the turnover buffer, for its preview's sentence. */
const describeTurnoverBuffer = ({
  shortfalls,
  turnoverBufferMinutes,
}: NonNullable<StatusChangePreview["turnoverBuffer"]>) =>
  shortfalls.length === 0
    ? "The turnover buffer stops no line: nothing is confirmed past it."
    : `These lines fit the stock but not the ${turnoverBufferMinutes}-minute turnover buffer the store keeps between rentals, and are confirmed past it all the same: ${shortfalls
        .map(
          (shortfall) =>
            `${describeShortfallLine(shortfall)}, ${shortfall.requested} asked, ${shortfall.available} free with the buffer`,
        )
        .join("; ")}. The reservation's history records it.`;

async function buildPreview(
  tx: Transaction,
  caller: StatusChangeCaller,
  locked: LockedReservation,
  to: ReservationStatus,
  overrides: Pick<StatusChangePreview, "overbooking" | "turnoverBuffer" | "demand" | "lateFee">,
): Promise<StatusChangePreview> {
  const { overbooking, turnoverBuffer, demand, lateFee } = overrides;
  const { store } = locked.snapshot;
  // As the payment writers read it: the reservation's, else the store's, an ISO code.
  const currency = normalizeCurrency(locked.currency, normalizeCurrency(store.settings?.currency));
  const name = [locked.customer?.firstName, locked.customer?.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  const customer =
    caller.customers && locked.customer ? { name, email: locked.customer.email } : null;
  const who = customer ? `${customer.name} (${customer.email})` : "the customer";
  const period = `${locked.startDate.toISOString()} to ${locked.endDate.toISOString()}`;

  const message = customerMessageOf(locked.status, to);
  const owed =
    message && locked.customer
      ? customerMessages(store.customerNotificationSettings, message, locked.customer)
      : [];
  // As the creation's preview says it: a message this instance cannot send never goes.
  const configured = {
    email: caller.ports.emailConfigured?.() !== false,
    sms: caller.ports.smsConfigured?.() !== false,
  };
  const messages = owed.filter((entry) => configured[entry.channel]);
  const messagesNotSent = owed
    .filter((entry) => !configured[entry.channel])
    .map((entry) => ({
      message: entry.message,
      channel: entry.channel,
      reason: NOT_CONFIGURED[entry.channel],
    }));
  const sends = [
    message && messages.length > 0
      ? `${who} gets the "${MESSAGE_NAMES[message]}" message by ${messages.map((entry) => entry.channel).join(" and ")}.`
      : "No message goes to the customer.",
    ...(message
      ? messagesNotSent.map(
          (entry) =>
            `The "${MESSAGE_NAMES[message]}" ${CHANNEL_NAMES[entry.channel]} cannot go out: this instance has no ${CHANNEL_NAMES[entry.channel]} service (${entry.reason}).`,
        )
      : []),
    message && messagesNotSent.length > 0
      ? "The store's inbox lists it as not sent, for the store to tell the customer itself."
      : null,
  ]
    .filter(Boolean)
    .join(" ");

  let moneyFacts: StatusChangePreview["money"] = null;
  if (to === "cancelled") {
    const rows = await tx
      .select({
        id: payments.id,
        type: payments.type,
        status: payments.status,
        amount: payments.amount,
        method: payments.method,
        currency: payments.currency,
        refundOfPaymentId: payments.refundOfPaymentId,
        stripeRefundId: payments.stripeRefundId,
        stripePaymentIntentId: payments.stripePaymentIntentId,
        stripeCheckoutSessionId: payments.stripeCheckoutSessionId,
      })
      .from(payments)
      .where(eq(payments.reservationId, locked.id));
    const deposit =
      getSettledPaymentAmount(rows, "deposit") - getSettledPaymentAmount(rows, "deposit_return");
    moneyFacts = {
      rentalPaid: money(getRentalPaid(rows, currency)),
      depositCollected: money(Math.max(0, deposit)),
      depositStatus: locked.depositStatus,
      refundedAutomatically: false,
    };
  }

  // A test reservation is never insured (packages/db test-reservations.ts).
  const insuranceContract =
    takesStock(locked.status, to) && locked.tulipInsuranceOptIn && !locked.isTest
      ? "created"
      : to === "cancelled" && locked.tulipContractId
        ? "cancelled"
        : null;

  const reservationLabel = `reservation #${locked.number}${customer ? ` for ${customer.name}` : ""} (${period}, ${locked.totalAmount} ${currency})`;
  const summary = [
    to === "cancelled"
      ? `Cancel ${reservationLabel}.`
      : to === "rejected"
        ? `Reject ${reservationLabel}.`
        : `Change ${reservationLabel} from ${locked.status} to ${to}.`,
    sends,
    takesStock(locked.status, to) ? "Its items leave the stock for these dates." : null,
    turnoverBuffer ? describeTurnoverBuffer(turnoverBuffer) : null,
    overbooking ? describeOverbooking(overbooking.shortfalls) : null,
    moneyFacts
      ? `Paid so far: ${moneyFacts.rentalPaid} ${currency} for the rental, ${moneyFacts.depositCollected} ${currency} of deposit (deposit status ${moneyFacts.depositStatus ?? "none"}). Nothing is refunded or released by the cancellation: refund from the reservation's payments.`
      : null,
    to === "cancelled" ? "The store's own notifications go out as set." : null,
    insuranceContract === "created" ? "The insurance contract is created." : null,
    insuranceContract === "cancelled" ? "The insurance contract is cancelled." : null,
    describeLateFee(lateFee ?? null),
  ]
    .filter(Boolean)
    .join(" ");

  return {
    summary,
    reservation: {
      id: locked.id,
      number: locked.number,
      from: locked.status,
      to,
      startDate: locked.startDate.toISOString(),
      endDate: locked.endDate.toISOString(),
      totalAmount: locked.totalAmount,
      currency,
    },
    customer,
    // Where each goes, to a caller who may read customers; otherwise only that it goes.
    messages: caller.customers
      ? messages.map((entry) => ({ ...entry, to: addressOf(entry.channel, locked) }))
      : messages,
    ...(messagesNotSent.length > 0 ? { messagesNotSent } : {}),
    reducesAvailability: takesStock(locked.status, to),
    overbooking,
    turnoverBuffer,
    money: moneyFacts,
    insuranceContract,
    ...(lateFee ? { lateFee } : {}),
    // Where the messages go, and in which language.
    recipientsHash: sha256(
      stableStringify({ locale: locked.locale, recipients: recipientsOf(messages, locked) }),
    ),
    demand,
  };
}

/** Why a change was refused, as the contract's error. */
function refusalError(locked: LockedReservation, to: ReservationStatus) {
  if (to === "cancelled") return reservationErrors.notCancellable(locked.status);
  return reservationErrors.transitionNotAllowed(locked.status, to, [
    ...getAllowedReservationStatusTransitions(locked.status),
  ]);
}

type TransactionOutcome =
  | { kind: "not_found" }
  | { kind: "refused"; error: Error }
  | { kind: "confirm"; refusal: ConfirmationRefusal }
  | {
      kind: "changed";
      locked: LockedReservation;
      from: ReservationStatus;
      to: ReservationStatus;
      effects: ReservationBillingEffect[];
      warnings: StatusChangeOutput["warnings"];
      /** The outbox rows of the change; the last is its analytics event. */
      effectIds: string[];
      /** The expiry of the rental's open Checkout Sessions, when it withdraws the rental. */
      sessionEffectIds: string[];
      messagesNotSent: StatusChangeOutput["messagesNotSent"];
      lateFee: ReturnLateFee | null;
    };

/** Now, to the second: a return's time is the one its late fee is computed to. */
const wholeSecondNow = () => new Date(Math.floor(Date.now() / 1000) * 1000);

/**
 * Changes a reservation's status, as the store asks: confirm, reject, pick
 * up, return or cancel. A confirmation with lines that fit the stock but not
 * the turnover buffer is refused with them
 * (RESERVATION_TURNOVER_BUFFER_CONFLICT) unless the request carries
 * `overrideTurnoverBuffer`; one the returnable stock cannot cover, with its
 * shortfalls (RESERVATION_INSUFFICIENT_CAPACITY) unless it carries
 * `allowOverbooking`. Neither flag passes the other's shortfalls. Passed, the
 * change is made, and its activity row records what each flag passed and
 * the credential. A held unit another booking holds or needs, and consumable
 * stock below zero, refuse whatever the flags. `confirm` is asked under the
 * locks when the change sends the customer a message, takes stock, or
 * cancels, or charges a late fee; its preview lists what each flag passes. A
 * late return is charged by the reservation's rule, or as `lateFee` asks
 * (`late-fee-records.ts`), in the same transaction. The
 * customer's message, the store's and the platform's notifications and the
 * analytics event go to the outbox in the same transaction. Then, once
 * committed: the fee, the insurance contract, the outbox's dispatch and the
 * revalidation.
 */
export async function changeStoreReservationStatus(
  caller: StatusChangeCaller,
  request: StatusChangeRequest,
  options: { confirm?: StatusConfirmStep } = {},
): Promise<StatusChangeOutput> {
  const { storeId } = caller;
  const { id, to } = request;
  const actor = activityActor(caller.transport);

  let outcome: TransactionOutcome;
  try {
    outcome = await runReservationChange(
      { reservationId: id, storeId },
      async (tx, lock): Promise<TransactionOutcome> => {
        const locked = await readLockedReservation(tx, id, storeId);
        if (!locked) return { kind: "not_found" };
        const from = locked.status;
        if (from === to || !canTransitionReservationStatus(from, to)) {
          return { kind: "refused", error: refusalError(locked, to) };
        }
        if (request.lateFee && to !== "completed") {
          return { kind: "refused", error: lateFeeErrors.notApplicable("not_returned") };
        }
        const catchUp = isCatchUpRequest(caller, request, locked.endDate);
        // A contract changed since it was signed is unsigned again: the new
        // terms are not the ones the customer accepted.
        const pickedUpUnsigned =
          to === "ongoing" && (await readContractState(id, tx))?.status !== "signed";
        if (
          pickedUpUnsigned &&
          !catchUp &&
          locked.snapshot.store.settings?.contractSignatureMode === "required"
        ) {
          return { kind: "refused", error: reservationErrors.contractUnsigned(id) };
        }
        // An inspection the store requires is recorded first, unless the
        // store catches up on a reservation that ended long ago.
        const missingInspection = await readMissingInspection(
          tx,
          { id, storeId, settings: locked.snapshot.store.settings },
          to,
        );
        if (missingInspection && !catchUp) {
          return {
            kind: "refused",
            error: reservationErrors.inspectionRequired(id, missingInspection),
          };
        }

        // Checks before the confirmation, so a caller is never asked to
        // confirm what cannot happen: the card gate, then the stock and the
        // consumables.
        // A test reservation is never billed, and passes it (packages/db test-reservations.ts).
        if (!locked.isTest && requiresReservationGate(from, to, actor)) {
          await assertStoreCanTakeReservations(tx, storeId);
        }
        // A change that takes stock is checked here, before the preview; its
        // verdict goes on the change's activity row, through `beforeWrite`.
        // Short stock, or a short turnover buffer, refuses unless the store
        // passes it on purpose, each with its own flag.
        const allowOverbooking = takesStock(from, to) && request.allowOverbooking === true;
        const overrideTurnoverBuffer =
          takesStock(from, to) && request.overrideTurnoverBuffer === true;
        const inventory = takesStock(from, to)
          ? await checkStoreConfirmationInventory(tx, id, storeId, {
              allowOverbooking,
              overrideTurnoverBuffer,
            })
          : null;
        const bookedOver = inventory?.bookedOver ?? [];
        const pastBuffer = inventory?.pastBuffer ?? [];
        // Consumables short refuse whatever the flags, as taking them would:
        // known before the preview, as the stock is.
        if (takesStock(from, to)) await checkReservationConsumables(tx, lock);
        // What the change takes of the stock, bound with its preview.
        const demand = stockDemandOf(
          await readReservationStockDemand(tx, lock, reservationStatusStockAction(from, to)),
        );

        // The time of the change, a return's own: its late fee is computed to it.
        const at = wholeSecondNow();
        const lateFee =
          to === "completed"
            ? await decideReturnLateFee(tx, storeId, id, {
                returnedAt: at,
                request: request.lateFee,
              })
            : null;

        // The preview, its confirmation and the queued messages share one snapshot.
        const preview = await buildPreview(tx, caller, locked, to, {
          overbooking: allowOverbooking ? { shortfalls: bookedOver } : null,
          turnoverBuffer:
            inventory && overrideTurnoverBuffer
              ? { shortfalls: pastBuffer, turnoverBufferMinutes: inventory.turnoverBufferMinutes }
              : null,
          demand,
          lateFee: lateFeeConfirmationOf(lateFee) ?? undefined,
        });
        if (options.confirm && statusChangeIsSensitive(from, to, preview.lateFee)) {
          const refusal = await options.confirm(preview, tx, confirmOverridePresentation(preview));
          // Committed: the new preview stays recorded for its token.
          if (refusal) return { kind: "confirm", refusal };
        }

        const warnings =
          to === "confirmed"
            ? evaluateReservationRules({
                startDate: locked.startDate,
                endDate: locked.endDate,
                storeSettings: locked.snapshot.store.settings,
              })
            : [];
        const change = await changeReservationStatus(tx, {
          lock,
          reservationId: id,
          storeId,
          to,
          actor,
          actorUserId: caller.userId,
          expectedFrom: from,
          now: to === "completed" ? at : undefined,
          beforeWrite: inventory
            ? async () => ({
                activityAt: inventory.activityAt,
                activityMetadata: {
                  ...inventory.activityMetadata,
                  // Booked over the stock, or confirmed past the buffer: by
                  // which key or grant, next to the actor.
                  ...(bookedOver.length > 0 || pastBuffer.length > 0
                    ? { credential: { kind: caller.credential.kind, id: caller.credential.id } }
                    : {}),
                },
              })
            : undefined,
          activity: {
            metadata: {
              ...(to === "rejected" && request.rejectionReason
                ? { rejectionReason: request.rejectionReason }
                : {}),
              // Handed over before the customer accepted the contract: kept in the history.
              ...(pickedUpUnsigned ? { contractUnsigned: true } : {}),
              // Closed long after its end without the inspection the store requires.
              ...(missingInspection ? { inspectionSkipped: missingInspection } : {}),
              ...(warnings.length > 0
                ? { validationWarnings: warnings, validationWarningsCount: warnings.length }
                : {}),
            },
          },
        });
        // The reservation is locked since the owner entry took it: it cannot
        // have moved. Thrown, never returned: what asking carried out (a token,
        // an approval) rolls back with the change.
        if (!change.changed) throw refusalError(locked, to);

        await writeReturnLateFee(tx, caller, lateFee);
        // It does nothing unless the reservation is now billable and not yet signed.
        await validateReservationContract(tx, id, storeId, "confirmation");
        await resolveDateChangeRequests(tx, id, locked.startDate, locked.endDate, change.to);
        // An earlier change's unsent customer messages this one makes false.
        const superseded = SUPERSEDED_CUSTOMER_MESSAGES[change.to];
        if (superseded) {
          await supersedeEffects(tx, storeId, customerMessageKeyPrefix(id), {
            field: "notification",
            values: superseded,
          });
        }
        const effectIds = await enqueueEffects(
          tx,
          storeId,
          buildStatusChangeEffects(locked.snapshot, {
            from: change.from,
            to: change.to,
            transport: caller.transport,
            rejectionReason: request.rejectionReason ?? null,
            warningCount: warnings.length,
            // The e-mail that cannot go is queued too: its sender gives it
            // up at once, and the store's inbox shows it.
            messages: [...preview.messages, ...(preview.messagesNotSent ?? [])],
          }),
        );
        // A rental withdrawn owes nothing more, late fees included: its open sessions are expired.
        const sessionEffectIds = isFeeVoidingReservationStatus(change.to)
          ? [
              ...(await enqueueRentalSessionsExpiry(tx, storeId, id)),
              ...(await closeLateFeeRequests(tx, storeId, id)),
            ]
          : [];
        return {
          kind: "changed",
          locked,
          from: change.from,
          to: change.to,
          effects: change.effects,
          warnings: warnings.map(({ key, params }) => ({ key, ...(params ? { params } : {}) })),
          effectIds,
          sessionEffectIds,
          messagesNotSent: preview.messagesNotSent ?? [],
          lateFee,
        };
      },
    );
  } catch (error) {
    if (isReservationChangeBusyError(error)) throw reservationErrors.busy(id);
    if (error instanceof ReservationUnitConflictError) {
      throw reservationErrors.unitsUnavailable(error.conflicts);
    }
    if (error instanceof ReservationCapacityShortfallError) {
      throw reservationErrors.insufficientCapacity(error.shortfalls);
    }
    if (error instanceof ReservationTurnoverBufferShortfallError) {
      throw reservationErrors.turnoverBufferShortfall(error.shortfalls);
    }
    if (error instanceof ConsumableStockError || error instanceof ReservationInventoryError) {
      throw error.message === "errors.reservationNotFound"
        ? reservationErrors.notFound(id)
        : reservationErrors.itemsUnavailable(error.message);
    }
    if (isStoreNotAcceptingReservationsError(error)) {
      emit(caller, {
        type: "reservation.gateRefused",
        store: caller.store,
        transport: caller.transport,
        reason: error.reason,
      });
      throw reservationErrors.storeNotAccepting(STORE_NOT_ACCEPTING_RESERVATIONS_ERROR);
    }
    throw error;
  }

  if (outcome.kind === "not_found") throw reservationErrors.notFound(id);
  if (outcome.kind === "confirm") return raiseConfirmation(outcome.refusal);
  if (outcome.kind !== "changed") throw outcome.error;

  // Right after commit: the pay-as-you-go fee is recorded or voided.
  await caller.ports.runReservationEffects(outcome.effects);

  const warnings = [...outcome.warnings];
  if (takesStock(outcome.from, outcome.to) && !outcome.locked.isTest) {
    const contractWarning = await caller.ports.insurance.createContract(id);
    if (contractWarning) warnings.push(contractWarning);
  } else if (outcome.to === "cancelled" && outcome.locked.tulipContractId) {
    await caller.ports.insurance.cancelContract(id);
  }

  const analyticsId = outcome.effectIds.at(-1);
  if (analyticsId && warnings.length !== outcome.warnings.length) {
    await amendEffectPayload(analyticsId, "warningCount", warnings.length).catch(() => {});
  }
  // A test reservation's own event: who rehearses the management side.
  const testEffectIds =
    outcome.locked.isTest && caller.userId
      ? await recordTestReservationEvent(
          testReservationAnalytics("test_reservation_managed", {
            storeId,
            distinctId: caller.userId,
            properties: { action: `status_${outcome.to}` },
          }),
        )
      : [];
  try {
    caller.ports.dispatchEffects([
      ...outcome.effectIds,
      ...outcome.sessionEffectIds,
      ...testEffectIds,
    ]);
  } catch (error) {
    // The rows stay pending: the cron sends them.
    console.error("Dispatching the effects of a status change failed:", error);
  }
  emit(caller, { type: "reservation.statusChanged", store: caller.store, reservationId: id });

  return {
    id,
    number: outcome.locked.number,
    from: outcome.from,
    to: outcome.to,
    warnings,
    messagesNotSent: outcome.messagesNotSent,
    lateFee: lateFeeChargeOf(outcome.lateFee),
  };
}

/** An effect must never fail a write that has committed. */
function emit(caller: StatusChangeCaller, event: ApiEvent) {
  try {
    caller.ports.afterCommit(event);
  } catch (error) {
    console.error("A reservation effect failed after its commit:", error);
  }
}

import {
  chargeableMinor,
  type DepositKind,
  isProcessorKey,
  PROCESSOR_MANIFESTS,
  type ProcessorKey,
} from "./manifests";

/** What a store's row says of how it takes payments online. */
export interface CollectingStore {
  /** `stores.payment_processor`: null for Stripe Connect. */
  readonly paymentProcessor: string | null;
  readonly stripeAccountId?: string | null;
  readonly stripeChargesEnabled?: boolean | null;
  readonly settings?: { readonly currency?: string | null } | null;
}

/**
 * What opens a store's new payments: Stripe Connect, or the processor it connected with
 * its own key. A payment already open is followed where it was opened, whatever this says.
 */
export type PaymentCollector =
  | { readonly kind: "stripe_connect"; readonly accountId: string }
  | { readonly kind: "processor"; readonly processor: ProcessorKey };

/**
 * Null when the store cannot take a payment online now: nothing is connected, or the
 * processor in use does not charge the store's currency. A store that chose a processor
 * is never sent back to Stripe silently.
 */
export function paymentCollectorOf(store: CollectingStore): PaymentCollector | null {
  const { paymentProcessor: processor } = store;
  if (processor) {
    if (!isProcessorKey(processor)) return null;
    const currency = (store.settings?.currency || "EUR").toUpperCase();
    return PROCESSOR_MANIFESTS[processor].currencies.has(currency)
      ? { kind: "processor", processor }
      : null;
  }
  return store.stripeAccountId && store.stripeChargesEnabled
    ? { kind: "stripe_connect", accountId: store.stripeAccountId }
    : null;
}

/** What a collector charges of an amount in minor units: some take no cents (`wholeUnits`). */
export const collectableMinor = (
  collector: PaymentCollector,
  minor: number,
  currency: string,
): number =>
  collector.kind === "processor"
    ? chargeableMinor(PROCESSOR_MANIFESTS[collector.processor], minor, currency)
    : minor;

export const canTakeOnlinePayments = (store: CollectingStore): boolean =>
  paymentCollectorOf(store) !== null;

/**
 * How a customer leaves a deposit online:
 * - `saved_card`: Stripe Connect keeps the card of the rental's payment, and blocks the
 *   deposit on it later without the customer;
 * - on a store's own processor (`DepositKind`), the customer does it on the processor's
 *   page: their card blocks it (`hold`), or they pay it and get it back (`refund`, `by_hand`).
 */
export type OnlineDeposit = "saved_card" | DepositKind;

/** Null when nothing takes one online: the deposit is taken at the pickup. */
export function onlineDepositOf(store: CollectingStore): OnlineDeposit | null {
  const collector = paymentCollectorOf(store);
  if (!collector) return null;
  return collector.kind === "processor"
    ? PROCESSOR_MANIFESTS[collector.processor].deposit
    : "saved_card";
}

/** The customer's money stays theirs: their card only blocks the deposit. */
export const isDepositHeld = (deposit: OnlineDeposit | null): boolean =>
  deposit === "saved_card" || deposit === "hold";

/**
 * Stripe Connect opens the store's payments. Deposits on a saved card, extensions paid
 * online, refunds of a rental from Louez and the marketplace need it.
 */
export const usesStripeConnect = (store: CollectingStore): boolean =>
  paymentCollectorOf(store)?.kind === "stripe_connect";

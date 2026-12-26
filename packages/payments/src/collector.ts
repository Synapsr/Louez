import {
  chargeableMinor,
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
 * Stripe Connect opens the store's payments. Deposits on a card, extensions paid online,
 * refunds from Louez and the marketplace need it.
 */
export const usesStripeConnect = (store: CollectingStore): boolean =>
  paymentCollectorOf(store)?.kind === "stripe_connect";

import type { PaymentCollector } from "@louez/payments/collector";
import { isProcessorKey, type ProcessorKey } from "@louez/payments/manifests";

/**
 * The origins of the payment rows Louez writes when a session is paid, not when
 * it creates it: an extension's session has no payment row before. These origins
 * use the store's current connected account. A payment request's session has its
 * pending row since it goes through the rental's gate (`rental-session-gate.ts`),
 * and an older one, written when it was paid, records the account Stripe answered
 * from: the session's own either way.
 */
const PAID_SESSION_ORIGINS: ReadonlySet<string> = new Set(["extension"]);

/**
 * Whether a payment row found by a checkout session's id is the one Louez
 * wrote when it created that session, whose account the session is read on.
 */
export const isSessionCreationRow = (row: { readonly origin: string | null }): boolean =>
  row.origin === null || !PAID_SESSION_ORIGINS.has(row.origin);

/**
 * The Stripe account a checkout session is read on, and the one account heard
 * about it, from the session's payment row of the reservation it names, found
 * by its session id: the account that row records, the one Louez created the
 * session on, and no other. A row that records none is read with the store's
 * connected account at the time the event or the return is read.
 */
export const checkoutSessionAccount = <StoreAccount extends string | null>({
  recordedAccountId,
  storeAccountId,
}: {
  readonly recordedAccountId: string | null;
  readonly storeAccountId: StoreAccount;
}): string | StoreAccount => recordedAccountId || storeAccountId;

/** A checkout session where it lives: a connected Stripe account, or the store's processor. */
export type OpenedCheckoutSession =
  | { sessionId: string; account: string; processor?: undefined }
  | { sessionId: string; processor: ProcessorKey; storeId: string; account?: undefined };

/**
 * The session a payment row names, to read where it was opened: on the row's processor, or
 * on the Stripe account of `checkoutSessionAccount`. Null when the row names none, or no
 * place to read it.
 */
export function openedCheckoutSession(
  row: {
    readonly checkoutSessionId: string | null;
    readonly processor: string | null;
    readonly origin: string | null;
    readonly stripeAccountId: string | null;
  },
  store: { readonly id: string; readonly stripeAccountId: string | null },
): OpenedCheckoutSession | null {
  const { checkoutSessionId: sessionId } = row;
  if (!sessionId) return null;
  if (row.processor !== null) {
    return isProcessorKey(row.processor)
      ? { sessionId, processor: row.processor, storeId: store.id }
      : null;
  }
  const account = checkoutSessionAccount({
    recordedAccountId: isSessionCreationRow(row) ? row.stripeAccountId : null,
    storeAccountId: store.stripeAccountId,
  });
  return account ? { sessionId, account } : null;
}

/** The columns of a payment row that say where its session is opened. */
export const collectorColumns = (collector: PaymentCollector) =>
  collector.kind === "stripe_connect"
    ? { method: "stripe" as const, processor: null, stripeAccountId: collector.accountId }
    : { method: "online" as const, processor: collector.processor, stripeAccountId: null };

/** Where the collector opens a session, for its row and for whoever reads it next. */
export const openedBy = (
  collector: PaymentCollector,
  storeId: string,
  sessionId: string,
): OpenedCheckoutSession =>
  collector.kind === "stripe_connect"
    ? { sessionId, account: collector.accountId }
    : { sessionId, processor: collector.processor, storeId };

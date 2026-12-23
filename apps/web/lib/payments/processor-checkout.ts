import "server-only";

import {
  type CheckoutState,
  type OpenedCheckout,
  PAYMENT_PROCESSORS,
  ProcessorError,
  type ProcessorKey,
} from "@louez/payments";

import { env } from "@/env";
import { log } from "@/lib/evlog";
import { CHECKOUT_SESSION_LIFETIME_SECONDS } from "@/lib/stripe";

import { markConnectionRefused, readPaymentConnection } from "./connections";

/** A processor's page of one store, as its payment row names it. */
export interface ProcessorSession {
  storeId: string;
  processor: ProcessorKey;
  sessionId: string;
}

interface OpenProcessorCheckoutInput {
  storeId: string;
  processor: ProcessorKey;
  /** The pending payment row the page pays. */
  paymentId: string;
  amountMinor: number;
  currency: string;
  description: string;
  customer: { email: string; name: string };
  /** The return completes the payment `payment` names, added here. */
  returnUrl: string;
  cancelUrl: string;
  locale: string | undefined;
}

/** Louez's own address for this connection's events, when a processor can reach it. */
function webhookUrlOf(connectionId: string): string | null {
  const url = new URL(`/api/webhooks/payments/${connectionId}`, env.NEXT_PUBLIC_APP_URL);
  const isPublic =
    url.protocol === "https:" && !/(^|\.)(localhost|localify|local|test)$/.test(url.hostname);
  return isPublic ? url.toString() : null;
}

const withPayment = (address: string, paymentId: string): string => {
  const url = new URL(address);
  url.searchParams.set("payment", paymentId);
  return url.toString();
};

async function refusedKeyIsMarked<T>(connectionId: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof ProcessorError && error.kind === "unauthorized") {
      await markConnectionRefused(connectionId);
    }
    throw error;
  }
}

/** Opens a page on the store's processor. Louez takes nothing there: the month end bills it. */
export async function openProcessorCheckout(
  input: OpenProcessorCheckoutInput,
): Promise<{ sessionId: string; url: string; expiresAt: Date }> {
  const connection = await readPaymentConnection(input.storeId, input.processor);
  if (!connection) throw new Error(`The store has no ${input.processor} key`);
  const expiresAt = new Date(Date.now() + CHECKOUT_SESSION_LIFETIME_SECONDS * 1000);
  const opened: OpenedCheckout = await refusedKeyIsMarked(connection.id, () =>
    PAYMENT_PROCESSORS[input.processor].createCheckout(connection.credentials, {
      reference: input.paymentId,
      amountMinor: input.amountMinor,
      currency: input.currency.toUpperCase(),
      description: input.description,
      customer: input.customer,
      returnUrl: withPayment(input.returnUrl, input.paymentId),
      cancelUrl: input.cancelUrl,
      webhookUrl: webhookUrlOf(connection.id),
      locale: input.locale ?? "en",
      expiresAt,
    }),
  );
  return { sessionId: opened.checkoutId, url: opened.url, expiresAt };
}

/**
 * What became of a page, asked from the processor; closed first with `close`, when it
 * lets it. Null when it cannot be told: no key any more, a key refused, or no answer.
 */
export async function readProcessorCheckout(
  { storeId, processor, sessionId }: ProcessorSession,
  { close }: { close: boolean },
): Promise<CheckoutState | null> {
  try {
    const connection = await readPaymentConnection(storeId, processor);
    if (!connection) return null;
    const { closeCheckout, readCheckout } = PAYMENT_PROCESSORS[processor];
    return await refusedKeyIsMarked(connection.id, async () => {
      const state = await readCheckout(connection.credentials, sessionId);
      if (!close || state.state !== "open") return state;
      // It may refuse, or be paid meanwhile: what it says next decides.
      await closeCheckout(connection.credentials, sessionId).catch(() => undefined);
      return readCheckout(connection.credentials, sessionId);
    });
  } catch (error) {
    log.warn({
      payments: {
        event: "processor_checkout_unread",
        storeId,
        processor,
        sessionId,
        error: error instanceof Error ? error.message : String(error),
      },
    });
    return null;
  }
}

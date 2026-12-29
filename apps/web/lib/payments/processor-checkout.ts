import "server-only";

import {
  PAYMENT_PROCESSORS,
  type PaymentProcessor,
  type ProcessorCredentials,
  ProcessorError,
  type ProcessorKey,
} from "@louez/payments";

import { env } from "@/env";
import { log } from "@/lib/evlog";
import { CHECKOUT_SESSION_LIFETIME_SECONDS } from "@/lib/stripe";

import {
  markConnectionRefused,
  notePageRefused,
  type PaymentConnection,
  readPaymentConnection,
} from "./connections";
import { type PageState, readPage, type ReadPageOptions } from "./read-page";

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
  customer: { email: string; name: string; phone?: string | null };
  /** The return completes the payment `payment` names, added here. */
  returnUrl: string;
  cancelUrl: string;
  locale: string | undefined;
  /** Keeps the amount on the customer's card instead of taking it: a deposit. */
  hold?: boolean;
  /** The days that deposit covers. */
  rental?: { from: string; to: string };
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

/**
 * Asks a store's processor with its key. A key it refuses is marked, for the settings to
 * say so. Throws a `ProcessorError`, `unauthorized` when the store has no key there.
 */
export async function askProcessor<T>(
  { storeId, processor }: { storeId: string; processor: ProcessorKey },
  ask: (
    processor: PaymentProcessor,
    credentials: ProcessorCredentials,
    connection: PaymentConnection,
  ) => Promise<T>,
): Promise<T> {
  const connection = await readPaymentConnection(storeId, processor);
  if (!connection) throw new ProcessorError("unauthorized", `${processor}: the store has no key`);
  try {
    return await ask(PAYMENT_PROCESSORS[processor], connection.credentials, connection);
  } catch (error) {
    if (error instanceof ProcessorError && error.kind === "unauthorized") {
      await markConnectionRefused(connection.id);
    }
    throw error;
  }
}

/**
 * Opens a page on the store's processor. Louez takes nothing there: the month end bills it.
 * One the processor refuses is noted: the account often lacks something only the store can add.
 */
export async function openProcessorCheckout(
  input: OpenProcessorCheckoutInput,
): Promise<{ sessionId: string; url: string; expiresAt: Date }> {
  const expiresAt = new Date(Date.now() + CHECKOUT_SESSION_LIFETIME_SECONDS * 1000);
  const opened = await askProcessor(input, async (processor, credentials, connection) => {
    try {
      const page = await processor.createCheckout(credentials, {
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
        hold: input.hold,
        rental: input.rental,
      });
      await notePageRefused(connection, false);
      return page;
    } catch (error) {
      if (error instanceof ProcessorError && error.kind === "refused") {
        await notePageRefused(connection, true);
      }
      throw error;
    }
  });
  return { sessionId: opened.checkoutId, url: opened.url, expiresAt };
}

/**
 * What became of a page (`readPage`), asked with the store's key. Null when it cannot be
 * told: no key any more, a key refused, or no answer.
 */
export async function readProcessorCheckout(
  session: ProcessorSession,
  options: ReadPageOptions = {},
): Promise<PageState | null> {
  try {
    return await askProcessor(session, (processor, credentials) =>
      readPage(processor, credentials, session.sessionId, options),
    );
  } catch (error) {
    const { storeId, processor, sessionId } = session;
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

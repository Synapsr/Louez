import {
  type CheckoutState,
  type PaymentProcessor,
  type ProcessorCredentials,
  ProcessorError,
} from "@louez/payments";

/** What a caller learns of a page: what the customer agreed to is either taken, or over. */
export type PageState = Exclude<CheckoutState, { state: "agreed" }>;

export interface ReadPageOptions {
  /** Close it first, when the processor lets it. */
  close?: boolean;
  /**
   * Take what the customer agreed to, or block it on a deposit's page, for a processor that
   * waits for Louez to ask: only for a page whose booking still waits for it.
   */
  take?: boolean;
}

/** The processor said no: reading the page again tells what is left of it. */
const ignoreRefusal = (error: unknown): void => {
  if (!(error instanceof ProcessorError) || error.kind !== "refused") throw error;
};

/**
 * What became of a page, as its processor says it. One that only takes money when Louez
 * asks can no longer be paid once Louez does not: agreed to and not taken, or refused, it
 * is `closed`, and the customer starts again on another. It throws when the processor does
 * not answer.
 */
export async function readPage(
  processor: PaymentProcessor,
  credentials: ProcessorCredentials,
  checkoutId: string,
  { close = false, take = false }: ReadPageOptions,
): Promise<PageState> {
  let read = await processor.readCheckout(credentials, checkoutId);
  if (read.state === "agreed" && take && !close && processor.takePayment) {
    const { hold } = read;
    await processor.takePayment(credentials, checkoutId, { hold }).catch(ignoreRefusal);
    read = await processor.readCheckout(credentials, checkoutId);
  }
  if (close && read.state === "open") {
    // Never paid without Louez, unless something is being settled there.
    if (processor.takePayment) return read.url ? { state: "closed" } : read;
    // It may refuse, or be paid meanwhile: what it says next decides.
    await processor.closeCheckout(credentials, checkoutId).catch(() => undefined);
    read = await processor.readCheckout(credentials, checkoutId);
  }
  return read.state === "agreed" ? { state: "closed" } : read;
}

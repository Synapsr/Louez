import {
  isProcessorKey,
  PROCESSOR_MANIFESTS,
  type ProcessorManifest,
} from "@louez/payments/manifests";

/** The store's own processor a payment was made on; null otherwise. */
export const processorOf = (payment: {
  readonly processor?: string | null;
}): Pick<ProcessorManifest, "name" | "paymentsUrl" | "deposit"> | null =>
  isProcessorKey(payment.processor) ? PROCESSOR_MANIFESTS[payment.processor] : null;

/**
 * The processor a deposit was paid on, or taken from a card, for the store to give it back:
 * from Louez when its `deposit` is `refund`, on the processor's own site otherwise.
 */
export const depositProcessorOf = (
  payments: readonly {
    readonly type: string;
    readonly status: string;
    readonly processor?: string | null;
  }[],
) => {
  const taken = payments.find(
    ({ type, status, processor }) =>
      (type === "deposit" || type === "deposit_capture") && status === "completed" && processor,
  );
  return taken ? processorOf(taken) : null;
};

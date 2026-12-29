import {
  isProcessorKey,
  PROCESSOR_MANIFESTS,
  type ProcessorManifest,
} from "@louez/payments/manifests";

/** The store's own processor a payment was made on, by its name and its page; null otherwise. */
export const processorOf = (payment: {
  readonly processor?: string | null;
}): Pick<ProcessorManifest, "name" | "paymentsUrl"> | null =>
  isProcessorKey(payment.processor) ? PROCESSOR_MANIFESTS[payment.processor] : null;

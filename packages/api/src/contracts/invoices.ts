import { z } from "zod";

import { apiError } from "../platform/errors";

/** The invoices the store issues for its reservations, and the ones it receives. */

export const generateReservationInvoiceInput = z.object({ reservationId: z.string().length(21) });
/** How many of the reservation's payments got their invoice now. */
export const generateReservationInvoiceOutput = z.object({ generatedCount: z.number().int() });

export const recheckInvoiceTransmissionInput = z.object({ invoiceId: z.string().length(21) });
export const recheckInvoiceTransmissionOutput = z.object({
  transmissionStatus: z.enum([
    "not_applicable",
    "pending",
    "sent",
    "validated",
    "rejected",
    "failed",
  ]),
});
export type RecheckInvoiceTransmissionOutput = z.infer<typeof recheckInvoiceTransmissionOutput>;

export const purchaseInvoiceInput = z.object({ receivedInvoiceId: z.string().length(21) });
export const refusePurchaseInvoiceInput = purchaseInvoiceInput.extend({
  // Free text forwarded to the PDP network, so it is bounded and trimmed here.
  reason: z.string().trim().max(500).optional(),
});
export const purchaseInvoiceWriteOutput = z.object({ ok: z.literal(true) });

export const invoiceErrors = {
  /** No such reservation in this store, or a store that issues no invoices. */
  invoicingDisabled: () =>
    apiError("CONFLICT", "INVOICING_DISABLED", {
      message: "This store issues no invoices, or has no such reservation.",
      i18nKey: "errors.generic",
    }),
  notFound: (id: string) =>
    apiError("NOT_FOUND", "INVOICE_NOT_FOUND", {
      message: `This store has no invoice ${id}.`,
      i18nKey: "errors.generic",
      details: { id },
    }),
};

export const purchaseInvoiceErrors = {
  /** Unknown invoice, no connected platform, or a refusal of the platform: the app logged which. */
  failed: () =>
    apiError("CONFLICT", "PURCHASE_INVOICE_ACTION_FAILED", {
      message: "The invoicing platform did not take this answer to the received invoice.",
      i18nKey: "errors.generic",
    }),
  syncFailed: () =>
    apiError("CONFLICT", "PURCHASE_INVOICE_SYNC_FAILED", {
      message: "The received invoices could not be read from the invoicing platform.",
      i18nKey: "errors.generic",
      retryable: true,
    }),
};

import type { RecheckInvoiceTransmissionOutput } from "../../contracts/invoices";

/** The invoices the store issues, lent by the app (apps/web lib/api/invoices-port.ts). */
export interface InvoicesPort {
  /**
   * Issues the invoice of each paid payment of the reservation that has none.
   * Throws `invoiceErrors.invoicingDisabled`.
   */
  generateForReservation: (input: {
    storeId: string;
    reservationId: string;
  }) => Promise<{ generatedCount: number }>;
  /**
   * Sends an invoice still to transmit, reads the platform's latest statuses,
   * and answers where the invoice stands. Throws `invoiceErrors.notFound`.
   */
  recheckTransmission: (input: {
    storeId: string;
    invoiceId: string;
  }) => Promise<RecheckInvoiceTransmissionOutput>;
}

/** A supplier's invoice the store answers. */
export interface ReceivedInvoiceRef {
  storeId: string;
  receivedInvoiceId: string;
}

/**
 * The store's answers to the invoices it receives, posted to the invoicing
 * platform by the app (apps/web lib/api/purchase-invoices-port.ts), which logs
 * a failure and revalidates the inbox. Accepting and refusing are legally
 * binding. Each throws `purchaseInvoiceErrors`.
 */
export interface PurchaseInvoicesPort {
  /** Posts `fr:204`: the store received the invoice. */
  acknowledge: (invoice: ReceivedInvoiceRef) => Promise<void>;
  /** Posts `fr:205`: the store accepts it. */
  accept: (invoice: ReceivedInvoiceRef) => Promise<void>;
  /** Posts `fr:210`: the store refuses it, with its reason. */
  refuse: (invoice: ReceivedInvoiceRef & { reason?: string }) => Promise<void>;
  /** Reads the latest received invoices and statuses, without waiting for the cron. */
  sync: () => Promise<void>;
}

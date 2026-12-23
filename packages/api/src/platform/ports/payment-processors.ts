import type { ProcessorKey } from "@louez/payments/manifests";

/**
 * What the store's own processors take from the app: the key that encrypts theirs, and
 * the pages it opened there (apps/web lib/api/payment-processors-port.ts).
 */
export interface PaymentProcessorsPort {
  /** Whether the instance has a key to encrypt the stores' with. */
  canKeepKeys: () => boolean;
  /** The columns of `store_payment_connections` that hold a key. */
  encryptCredentials: (credentials: Readonly<Record<string, string>>) => {
    credentialsEncrypted: string;
    keyVersion: number;
  };
  /**
   * Closes the pages the store's customers may still pay on there, records those already
   * paid, and counts what stays open.
   */
  closeOpenPages: (storeId: string, processor: ProcessorKey) => Promise<{ stillOpen: number }>;
}

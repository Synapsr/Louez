import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";

export type OfferedProcessor = PaymentProcessorsView["processors"][number];

/**
 * The processors worth showing: one that charges the store's currency and takes businesses
 * of its country, or any the store has a key at. A key that no longer serves stays in
 * sight, to be used again or removed.
 */
export const offeredProcessors = ({ processors }: PaymentProcessorsView): OfferedProcessor[] =>
  processors.filter(
    ({ connection, chargesCurrency, opensInCountry }) =>
      connection !== null || (chargesCurrency && opensInCountry !== false),
  );

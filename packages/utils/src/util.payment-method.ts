/**
 * A payment the customer made on a hosted page Louez opened and followed: through Stripe
 * Connect (`stripe`), or the processor a store connected with its own key (`online`). It
 * is never recorded, changed or deleted by hand.
 */
export const isOnlinePaymentMethod = (method: string | null | undefined): boolean =>
  method === "stripe" || method === "online";

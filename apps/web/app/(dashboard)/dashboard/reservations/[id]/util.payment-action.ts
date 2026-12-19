/**
 * A money dialog another part of the reservation page asks the payments card
 * to open: the counter, its open points, the Actions menu, the pickup and
 * return dialogs and the phone bar all reuse the payments card's own dialogs
 * instead of duplicating them.
 *
 * - `rental` / `deposit`: "Enregistrer un paiement", type preset, amount
 *   prefilled with `amount` and method preset with `method` when given.
 * - `damage`: "Déclarer des dommages".
 * - `depositReturn`: "Restituer la caution", with its suggested amount.
 * - `refund`: "Rembourser ce paiement" for the one refundable payment; with
 *   several, the payments open so the store picks which.
 * - `createHold` / `captureHold` / `releaseHold`: hold the card on file for
 *   the deposit, charge the live hold, or release it (each its confirmation).
 * - `requestPayment` / `requestDeposit`: the payment link, open on its choice
 *   or preset to the deposit.
 */
export type PaymentActionKind =
  | "rental"
  | "deposit"
  | "damage"
  | "depositReturn"
  | "refund"
  | "createHold"
  | "captureHold"
  | "releaseHold"
  | "requestPayment"
  | "requestDeposit";

/** A method the store records money by hand with. */
export type ManualPaymentMethod = "cash" | "card" | "transfer" | "check" | "other";

export type PaymentActionRequest = {
  kind: PaymentActionKind;
  amount?: number;
  method?: ManualPaymentMethod;
  /** Changes on every request, so asking twice for the same dialog reopens it. */
  key: number;
};

/** How the requested dialog closed: `done` when its form was submitted. */
export type PaymentActionOutcome = {
  kind: PaymentActionKind;
  done: boolean;
};

export function paymentActionRequest(
  kind: PaymentActionKind,
  amount?: number,
  method?: ManualPaymentMethod,
): PaymentActionRequest {
  return { kind, amount, method, key: Date.now() };
}

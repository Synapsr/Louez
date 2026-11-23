/**
 * A money dialog another part of the reservation page asks the payments card
 * to open: the action card's checklist, the pickup and return dialogs and the
 * mobile action bar all reuse the payments card's own dialogs instead of
 * duplicating them.
 *
 * - `rental` / `deposit`: "Enregistrer un paiement", type preset, amount
 *   prefilled with `amount` when given.
 * - `damage`: "Déclarer des dommages".
 * - `depositReturn`: "Restituer la caution", with its suggested amount.
 * - `refund`: "Rembourser ce paiement" for the one refundable payment; with
 *   several, the payment history opens so the store picks which.
 */
export type PaymentActionKind = "rental" | "deposit" | "damage" | "depositReturn" | "refund";

export type PaymentActionRequest = {
  kind: PaymentActionKind;
  amount?: number;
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
): PaymentActionRequest {
  return { kind, amount, key: Date.now() };
}

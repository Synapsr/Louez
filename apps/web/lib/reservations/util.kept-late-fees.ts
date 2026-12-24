/**
 * What is left of the late fees kept from a payment (a deposit, or the capture of
 * a card hold) once a part of it was refunded. A refund gives back what was not
 * kept for them first, then the fees, the last one kept first: the store keeps
 * them as long as the payment still covers them.
 *
 * `net`, what is left of the payment; `kept`, what each fee took of it, oldest
 * first; both in the same unit. Pure: the payments are brought down by it
 * (`recordChargeRefunds`) and their credit notes are counted from it.
 */
export const keptAfterRefunds = (net: number, kept: readonly number[]): number[] => {
  let left = Math.max(0, net);
  return kept.map((amount) => {
    const still = Math.min(amount, left);
    left -= still;
    return still;
  });
};

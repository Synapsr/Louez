import type { DepositReturnFollowUp } from "@louez/api/contracts/deposit-returns";

/** A line of the deposit return card, by its message key under `rows`. */
export interface DepositReturnRow {
  key: "heldOnCard" | "collected" | "retained" | "returned" | "remaining";
  amount: string;
  /** Taken off what was collected. */
  deducted: boolean;
}

const isZero = (amount: string) => Number(amount) === 0;

/**
 * The lines the card shows, in the API's figures: a card hold, what was kept
 * and what was given back only when there is some; what was collected and
 * what is left always, the second last.
 */
export const depositReturnRows = (
  followUp: Pick<
    DepositReturnFollowUp,
    "heldOnCard" | "collected" | "retained" | "returned" | "remaining"
  >,
): DepositReturnRow[] => [
  ...(isZero(followUp.heldOnCard)
    ? []
    : [{ key: "heldOnCard" as const, amount: followUp.heldOnCard, deducted: false }]),
  { key: "collected", amount: followUp.collected, deducted: false },
  ...(isZero(followUp.retained)
    ? []
    : [{ key: "retained" as const, amount: followUp.retained, deducted: true }]),
  ...(isZero(followUp.returned)
    ? []
    : [{ key: "returned" as const, amount: followUp.returned, deducted: true }]),
  { key: "remaining", amount: followUp.remaining, deducted: false },
];

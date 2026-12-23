import {
  fromHundredths,
  hundredthsOf,
  recordedPaymentAmount,
  type RecordedAmountVerdict,
} from "@louez/api/services/payment-amount";

import { typedAmount } from "@/lib/reservations/util.typed-amount";

import { parseAmountInput } from "./util.payment-amount-input";

export type CaptureAmounts =
  | {
      ok: true;
      /** Everything taken from the card, as the capture is sent it. */
      amount: string;
      /** The part of it for the late fees, when there is one. */
      lateFeeAmount: string | null;
      /** Something else than late fees is taken: the store says why. */
      needsReason: boolean;
    }
  | { ok: false; refusal: Exclude<RecordedAmountVerdict, { ok: true }>["refusal"] };

/** An amount left empty, or a zero, takes nothing. */
const takesNothing = (text: string) => /^[0.,]*$/.test(text.trim());

/**
 * What a capture of the deposit's hold takes, from its two amounts as typed: the
 * late fees still owed, and the rest (damages, a loss). A hold is captured once,
 * so both go in one capture. Each is judged as the capture judges it, as text in
 * the currency's decimals; the sum is counted in hundredths, never as a float.
 */
export function captureAmounts(input: {
  amount: string;
  lateFee: string;
  currency: string;
}): CaptureAmounts {
  const read = (text: string, type: "damage" | "late_fee"): RecordedAmountVerdict | null =>
    takesNothing(text)
      ? null
      : recordedPaymentAmount(typedAmount(parseAmountInput(text)) ?? "", type, input.currency);
  const other = read(input.amount, "damage");
  const lateFee = read(input.lateFee, "late_fee");
  if (other && !other.ok) return { ok: false, refusal: other.refusal };
  if (lateFee && !lateFee.ok) return { ok: false, refusal: lateFee.refusal };
  if (!other && !lateFee) return { ok: false, refusal: "amount_invalid" };
  const total = [other, lateFee].reduce(
    (sum, verdict) => sum + (verdict?.ok ? hundredthsOf(verdict.amount) : 0),
    0,
  );
  return {
    ok: true,
    amount: fromHundredths(total),
    lateFeeAmount: lateFee?.ok ? lateFee.amount : null,
    needsReason: other !== null,
  };
}

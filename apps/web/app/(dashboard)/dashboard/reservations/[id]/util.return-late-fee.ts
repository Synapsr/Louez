import {
  LATE_FEE_WAIVE_REASONS,
  type LateFee,
  type LateFeePreview,
  type LateFeeRequestInput,
} from "@louez/api/contracts/late-fees";
import type { ReservationReturn } from "@louez/api/contracts/reservations";

/**
 * What the return dialogs say and send of a late fee. The amount on screen is
 * the one recorded: it is read once, when the dialog opens or its selection
 * changes, and sent with the return, however long the store takes. Pure.
 */

/** What the store chose, instead of the amount its rule gives. */
export type LateFeeChoice =
  | { kind: "rule" }
  /** Typed, or the proposal of a return seven days late or more, added. */
  | { kind: "amount"; amount: number }
  /** Cancelled. `custom` while the store types a reason of its own. */
  | { kind: "waived"; reason: string; custom: boolean };

export const LATE_FEE_BY_RULE: LateFeeChoice = { kind: "rule" };

export type ReturnLateFeeState =
  /** Nothing to say: no rule, or back in time. */
  | "none"
  | "charged"
  /** Due seven days ago or more: proposed, charged only once the store adds it. */
  | "suggested"
  | "waived";

export interface ReturnLateFee {
  state: ReturnLateFeeState;
  lateMinutes: number;
  /** What the rule gives. */
  computed: number;
  /** What the return will record. */
  amount: number;
  /** Above the rule's cap: the most it may be, and nothing is sent. */
  aboveCap: number | null;
  /** Typed as nothing: the fee is cancelled with a reason instead, and nothing is sent. */
  zeroTyped: boolean;
  /** A reason of the store's own not typed yet. */
  reasonMissing: boolean;
  /** Sent with the return; undefined only when there is nothing to say of a fee. */
  request: LateFeeRequestInput | undefined;
  canConfirm: boolean;
}

/**
 * Without a word of the late fee, the server charges what its rule gives at
 * that moment. A return the dialog shows no fee for says so: should one have
 * begun while the dialog stayed open, the return is refused and shows it.
 */
const NOTHING: LateFeeRequestInput = { amount: "0" };

const nothingToSay = (request: LateFeeRequestInput | undefined): ReturnLateFee => ({
  state: "none",
  lateMinutes: 0,
  computed: 0,
  amount: 0,
  aboveCap: null,
  zeroTyped: false,
  reasonMissing: false,
  request,
  canConfirm: true,
});

/** The fee of a return being filled in, from what the server read and what the store chose. */
export function returnLateFee(
  /** Null: the reservation keeps a rule, and nothing of this return is late. */
  preview: LateFeePreview | null,
  choice: LateFeeChoice,
): ReturnLateFee {
  if (!preview?.ruleSnapshot || !preview.late) return nothingToSay(NOTHING);
  const computed = Number(preview.computed);
  const shown = { lateMinutes: preview.lateMinutes, computed };

  if (choice.kind === "waived") {
    const reason = choice.reason.trim();
    return {
      ...shown,
      state: "waived",
      amount: 0,
      aboveCap: null,
      zeroTyped: false,
      reasonMissing: reason === "",
      request: reason === "" ? undefined : { waive: true, reason },
      canConfirm: reason !== "",
    };
  }
  if (choice.kind === "rule" && preview.suggestedOnly && computed > 0) {
    return {
      ...shown,
      state: "suggested",
      amount: 0,
      aboveCap: null,
      zeroTyped: false,
      reasonMissing: false,
      // Recorded as proposed: the store may still add it after the return.
      request: undefined,
      canConfirm: true,
    };
  }

  const amount = choice.kind === "amount" ? choice.amount : computed;
  const maxAmount = preview.maxAmount === null ? null : Number(preview.maxAmount);
  const aboveCap = maxAmount !== null && amount > maxAmount ? maxAmount : null;
  const zeroTyped = amount <= 0 && computed > 0;
  const canConfirm = aboveCap === null && !zeroTyped;
  return {
    ...shown,
    state: "charged",
    amount,
    aboveCap,
    zeroTyped,
    reasonMissing: false,
    request: canConfirm
      ? { amount: choice.kind === "amount" ? amount.toFixed(2) : preview.computed }
      : undefined,
    canConfirm,
  };
}

export type LateFeeWaiveReason = (typeof LATE_FEE_WAIVE_REASONS)[number];

/** The reason as one the dashboard offers, shown in the reader's language; null for the store's own words. */
export const lateFeeWaiveReasonOf = (reason: string): LateFeeWaiveReason | null =>
  LATE_FEE_WAIVE_REASONS.find((code) => code === reason) ?? null;

const hundredths = (amount: string | null | undefined) => Math.round(Number(amount ?? 0) * 100);

/** Where a reservation stands on its late fees, as its payments show it. */
export interface LateFeeStanding {
  applied: number;
  paid: number;
  due: number;
  /** What its rule gave seven days late or more, proposed and not added. */
  suggested: number;
  /** Why the store cancelled them, when nothing is left of them; null otherwise. */
  waived: { reason: string | null } | null;
}

/** The late fees recorded on a reservation; null when none of its returns had one. */
export function lateFeeStanding(lateFee: LateFee | null): LateFeeStanding | null {
  if (!lateFee || lateFee.fees.length === 0) return null;
  const applied = Number(lateFee.applied);
  const waivedFees = lateFee.fees.filter((fee) => fee.waivedAt !== null);
  return {
    applied,
    paid: Number(lateFee.paid ?? 0),
    due: Number(lateFee.due ?? 0),
    suggested:
      lateFee.fees
        .filter((fee) => fee.suggested)
        .reduce((sum, fee) => sum + hundredths(fee.computed), 0) / 100,
    waived:
      applied === 0 && waivedFees.length > 0
        ? { reason: waivedFees.at(-1)?.waiveReason ?? null }
        : null,
  };
}

/** What undoing a partial return does to the reservation's late fees. */
export type UndoneLateFees =
  /** Nothing is owed for it, or what is stays owed. */
  | { kind: "none" }
  /** They are cancelled with it. */
  | { kind: "cancelled" }
  /** The customer paid more than would be left: refunded first, or it is not undone. */
  | { kind: "paid"; paid: number };

/**
 * The late fees undoing a partial return cancels, as the server does (packages/api
 * services/late-fee-records.ts, `undoneLateFees`, `refusePaidLateFees`): its own, by
 * line, and those of the lines that never come back in part, which came with the
 * last return. An amount per day covers the whole action, and stays owed while
 * another of its returns stands.
 */
export function lateFeesUndoneBy(
  undone: Pick<ReservationReturn, "id" | "actionKey">,
  returns: readonly Pick<ReservationReturn, "id" | "actionKey" | "cancelledAt">[],
  lateFee: Pick<LateFee, "fees" | "applied" | "paid"> | null,
  /** The lines that come back in part (`lineReturnState`). */
  returnableLineIds: ReadonlySet<string>,
): UndoneLateFees {
  const actionStands = returns.some(
    (entry) =>
      entry.id !== undone.id && entry.actionKey === undone.actionKey && entry.cancelledAt === null,
  );
  const cancelled = (lateFee?.fees ?? [])
    .filter((fee) =>
      fee.reservationItemId === null
        ? fee.returnId === undone.id && !actionStands
        : fee.returnId === undone.id || !returnableLineIds.has(fee.reservationItemId),
    )
    .reduce((sum, fee) => sum + hundredths(fee.amount), 0);
  if (cancelled === 0) return { kind: "none" };
  const paid = hundredths(lateFee?.paid);
  return hundredths(lateFee?.applied) - cancelled < paid
    ? { kind: "paid", paid: paid / 100 }
    : { kind: "cancelled" };
}

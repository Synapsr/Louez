import type { CancellationPolicy } from "@louez/types";

export type FreeCancellationWindow =
  | { kind: "anytime" }
  | { kind: "hours"; count: number }
  | { kind: "days"; count: number };

const HOURS_PER_DAY = 24;
/** Display whole days starting at 3 days (72h); 24h and 48h stay in hours. */
const DAYS_DISPLAY_THRESHOLD_HOURS = 72;

/**
 * Resolve the store's free-cancellation deadline for customer reassurance.
 * Uses `freeCancellationHours` when set, or falls back to the tightest 100%
 * refund tier. Returns `null` when the policy is disabled or offers no full
 * refund window.
 */
export const resolveFreeCancellationWindow = (
  policy: CancellationPolicy | null | undefined,
): FreeCancellationWindow | null => {
  if (!policy?.enabled) {
    return null;
  }

  let hours: number | null =
    typeof policy.freeCancellationHours === "number" && policy.freeCancellationHours >= 0
      ? policy.freeCancellationHours
      : null;

  if (hours === null && policy.tiers && policy.tiers.length > 0) {
    const fullRefundHours = policy.tiers
      .filter((tier) => tier.refundPercent === 100 && tier.hoursBeforeStart >= 0)
      .map((tier) => tier.hoursBeforeStart);
    if (fullRefundHours.length > 0) {
      hours = Math.min(...fullRefundHours);
    }
  }

  if (hours === null) {
    return null;
  }

  if (hours === 0) {
    return { kind: "anytime" };
  }

  if (hours >= DAYS_DISPLAY_THRESHOLD_HOURS && hours % HOURS_PER_DAY === 0) {
    return { kind: "days", count: hours / HOURS_PER_DAY };
  }

  return { kind: "hours", count: hours };
};

export const hasFreeCancellation = (policy: CancellationPolicy | null | undefined): boolean =>
  resolveFreeCancellationWindow(policy) !== null;

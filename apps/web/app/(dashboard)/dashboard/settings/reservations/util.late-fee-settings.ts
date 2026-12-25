import { DEFAULT_LATE_FEE_GRACE_MINUTES, type LateFeeMethod, type LateFeeRule } from "@louez/types";
import { LATE_FEE_GRACE_MAX_MINUTES } from "@louez/validations";

/**
 * The store's late fees as the settings form holds them: a choice of three,
 * and figures kept while the store tries one then another. Pure.
 */
export interface LateFeeSettingsValue {
  method: LateFeeMethod | "off";
  /** Per day started; only with `fixed_per_day`. */
  amount: number | null;
  graceMinutes: number;
  /** The most one reservation is charged; null for none. */
  cap: number | null;
}

export const LATE_FEE_SETTINGS_METHODS = [
  "off",
  "rental_rate",
  "fixed_per_day",
] as const satisfies ReadonlyArray<LateFeeSettingsValue["method"]>;

const amountOf = (stored: string | null | undefined) => (stored == null ? null : Number(stored));

export const lateFeeSettingsValue = (
  rule: LateFeeRule | null | undefined,
): LateFeeSettingsValue => ({
  method: rule?.method ?? "off",
  amount: amountOf(rule?.amount),
  graceMinutes: rule?.graceMinutes ?? DEFAULT_LATE_FEE_GRACE_MINUTES,
  cap: amountOf(rule?.cap),
});

/** The rule the form's figures make; null while late fees are off. */
export const lateFeeRuleOf = (value: LateFeeSettingsValue): LateFeeRule | null =>
  value.method === "off"
    ? null
    : {
        method: value.method,
        amount: value.method === "fixed_per_day" ? (value.amount ?? 0).toFixed(2) : null,
        graceMinutes: value.graceMinutes,
        cap: value.cap === null || value.cap === 0 ? null : value.cap.toFixed(2),
      };

/** Whether the form asks for another rule than the one saved. */
export const lateFeeRuleChanged = (value: LateFeeSettingsValue, saved: LateFeeRule | null) =>
  JSON.stringify(lateFeeRuleOf(value)) !==
  JSON.stringify(lateFeeRuleOf(lateFeeSettingsValue(saved)));

const GRACE_CHOICES = [0, 15, 30, 60, 120, 180, 240, 720, LATE_FEE_GRACE_MAX_MINUTES];

/** The grace periods offered, with the saved one when the API set another. */
export const lateFeeGraceChoices = (current: number): number[] =>
  [...new Set([...GRACE_CHOICES, current])].sort((a, b) => a - b);

/** The help's example is due back at six and comes back a day and three hours late. */
const EXAMPLE_LATE_MINUTES = 27 * 60;
const MINUTES_PER_DAY = 1440;

/**
 * What the example costs with an amount per day: the days started past the
 * grace period, within the cap. Null before an amount is typed.
 */
export const lateFeeDailyExample = (
  value: LateFeeSettingsValue,
): { days: number; amount: number } | null => {
  if (!value.amount) return null;
  const days = Math.ceil((EXAMPLE_LATE_MINUTES - value.graceMinutes) / MINUTES_PER_DAY);
  const amount = Math.round(days * value.amount * 100) / 100;
  return { days, amount: value.cap ? Math.min(amount, value.cap) : amount };
};

import type { LateFeeRule } from "@louez/types";

import {
  lateFeeRuleChanged,
  lateFeeRuleOf,
  type LateFeeSettingsValue,
} from "./util.late-fee-settings";

/** The rules sent only when changed, as the store has them saved. */
interface SavedRules {
  depositReturnDeadlineDays: number | null;
  lateFees: LateFeeRule | null;
}

/**
 * What the reservation rules form sends: every rule it shows, and the deposit
 * return deadline and the late fees only when they differ from those saved, so
 * a save of another rule never writes back one someone changed meanwhile.
 */
export function buildReservationRulesUpdate<
  T extends { depositReturnDeadlineDays: number | null; lateFees: LateFeeSettingsValue },
>(values: T, saved: SavedRules) {
  const { depositReturnDeadlineDays, lateFees, ...rules } = values;
  return {
    ...rules,
    ...(depositReturnDeadlineDays === saved.depositReturnDeadlineDays
      ? {}
      : { depositReturnDeadlineDays }),
    ...(lateFeeRuleChanged(lateFees, saved.lateFees) ? { lateFees: lateFeeRuleOf(lateFees) } : {}),
  };
}

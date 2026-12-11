/**
 * What the reservation rules form sends: every rule it shows, and the deposit
 * return deadline only when it differs from the one saved, so a save of
 * another rule never writes back a deadline someone changed meanwhile.
 */
export function buildReservationRulesUpdate<T extends { depositReturnDeadlineDays: number | null }>(
  values: T,
  savedDeadlineDays: number | null,
): T | Omit<T, "depositReturnDeadlineDays"> {
  if (values.depositReturnDeadlineDays !== savedDeadlineDays) return values;
  const { depositReturnDeadlineDays: _unchanged, ...rules } = values;
  return rules;
}

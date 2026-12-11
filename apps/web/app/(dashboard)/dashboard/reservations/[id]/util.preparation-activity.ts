/** The history entries of the "Prepared" mark. */
const PREPARATION_ACTIVITY_TYPES: ReadonlySet<string> = new Set([
  "prepared",
  "preparation_cleared",
]);

/**
 * The history as the reservation's page shows it. While the store does not
 * mark reservations prepared, the entries about the mark stay recorded but are
 * not shown; they show again once preparation is turned back on.
 */
export const visibleActivity = <T extends { activityType: string }>(
  activities: readonly T[],
  preparationEnabled: boolean,
): T[] =>
  preparationEnabled
    ? [...activities]
    : activities.filter((entry) => !PREPARATION_ACTIVITY_TYPES.has(entry.activityType));

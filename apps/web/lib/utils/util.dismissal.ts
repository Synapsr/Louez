const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether a card closed at `dismissedAt` is still closed at `now`: it stays closed `days`
 * days, then shows again. A card never closed is open.
 */
export function isDismissedFor(dismissedAt: Date | null, now: Date, days: number): boolean {
  if (!dismissedAt) return false;
  return now.getTime() - dismissedAt.getTime() < days * DAY_MS;
}

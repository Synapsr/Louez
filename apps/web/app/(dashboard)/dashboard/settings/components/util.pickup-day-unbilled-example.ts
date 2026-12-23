const MINUTES_PER_DAY = 1440;
/** The latest example pickup an hour after the cutoff could give without leaving Friday. */
const LATEST_HOUR_LATER = 23 * 60;
/** From a cutoff at 23:00, the example picks up at 23:30, or at the cutoff itself past it. */
const LATE_EXAMPLE = 23 * 60 + 30;

const toMinutes = (time: string): number | null => {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes < MINUTES_PER_DAY ? minutes : null;
};

const toTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * The pickup time of the settings' example ("pickup Friday at …"): an hour
 * after the cutoff, still on Friday evening. From 23:00 an hour later would
 * be Saturday, so the example picks up at 23:30, or at the cutoff itself
 * when it is later. Null for a time not yet typed in full.
 */
export const pickupDayUnbilledExampleTime = (cutoffTime: string): string | null => {
  const cutoff = toMinutes(cutoffTime);
  if (cutoff === null) return null;
  if (cutoff < LATEST_HOUR_LATER) return toTime(cutoff + 60);
  return toTime(Math.max(cutoff, LATE_EXAMPLE));
};

import { splitDurationMinutes } from "@louez/utils";

/** The translator a duration label needs: next-intl's `t`, client or server, unscoped. */
export type DurationLabelTranslator = (key: string, values: { count: number }) => string;

const PLURAL_KEYS = {
  day: "common.days",
  hour: "common.hours",
  minute: "common.minutes",
} as const;

/**
 * A store rule's duration in minutes, in words and in the unit its compact
 * form names: "1 jour", "3 heures", "30 minutes". A week reads "7 jours".
 */
export const formatDurationLabel = (t: DurationLabelTranslator, minutes: number): string => {
  const { count, unit } = splitDurationMinutes(minutes);
  return t(PLURAL_KEYS[unit], { count });
};

/**
 * A server error's params with their `duration` in words when the server sent
 * its minutes (`durationMinutes`); otherwise as they came.
 */
export const withDurationLabel = (
  params: Record<string, string | number> | undefined,
  formatDuration: (minutes: number) => string,
): Record<string, string | number> | undefined =>
  typeof params?.durationMinutes === "number"
    ? { ...params, duration: formatDuration(params.durationMinutes) }
    : params;

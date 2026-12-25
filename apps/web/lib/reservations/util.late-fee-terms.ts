import type { LateFeeRule } from "@louez/types";

/**
 * A late fee rule and a lateness in words, the same ones wherever they show:
 * the contract, the checkout, the return dialog, the settings. Pure: the caller
 * hands over its translator (`common.lateFee`) and its money format.
 */

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

type DurationUnit = "day" | "hour" | "minute";

const durationIn = (minutes: number, locale: string, unitDisplay: "short" | "long"): string => {
  const total = Math.max(0, Math.floor(minutes));
  const days = Math.floor(total / MINUTES_PER_DAY);
  const hours = Math.floor((total % MINUTES_PER_DAY) / MINUTES_PER_HOUR);
  // Past a day, the minutes say nothing more.
  const rest = days > 0 ? 0 : total % MINUTES_PER_HOUR;
  const parts: Array<[number, DurationUnit]> = [
    [days, "day"],
    [hours, "hour"],
    [rest, "minute"],
  ];
  const said = parts.filter(([value]) => value > 0);
  return (said.length > 0 ? said : [parts[2]])
    .map(([value, unit]) =>
      new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay }).format(value),
    )
    .join(" ");
};

/** How late a return is, in short and on one line: "3 h", "2 h 15 min", "1 j 3 h". */
export const formatLateDuration = (minutes: number, locale: string): string =>
  durationIn(minutes, locale, "short").replace(/ /g, "\u00a0");

/** A grace period in full words: "30 minutes", "1 heure". */
export const formatGracePeriod = (minutes: number, locale: string): string =>
  durationIn(minutes, locale, "long");

/** The words a rule is said with: a translator of `common.lateFee`, a money and a locale. */
export interface LateFeeTermsWords {
  t: (
    key: "terms.rentalRate" | "terms.dailyAmount" | "terms.grace" | "terms.cap",
    values?: Record<string, string>,
  ) => string;
  money: (amount: number) => string;
  locale: string;
}

/** What a rule costs, one sentence each: the price, the grace period, the cap. */
export const lateFeeTerms = (
  rule: LateFeeRule,
  { t, money, locale }: LateFeeTermsWords,
): string[] => [
  rule.method === "fixed_per_day"
    ? t("terms.dailyAmount", { amount: money(Number(rule.amount ?? 0)) })
    : t("terms.rentalRate"),
  ...(rule.graceMinutes > 0
    ? [t("terms.grace", { duration: formatGracePeriod(rule.graceMinutes, locale) })]
    : []),
  ...(rule.cap === null ? [] : [t("terms.cap", { amount: money(Number(rule.cap)) })]),
];

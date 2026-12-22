/**
 * Hours and minutes the way the locale reads its clock: "09:00" where the day
 * runs on 24 hours, "9:00 AM" where it runs on 12 (`hour: "2-digit"` alone
 * printed "02:00 PM" in English).
 */
export const clockTimeOptions = (
  locale: string,
): Pick<Intl.DateTimeFormatOptions, "hour" | "minute"> => {
  const { hourCycle } = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions();
  return {
    hour: hourCycle === "h11" || hourCycle === "h12" ? "numeric" : "2-digit",
    minute: "2-digit",
  };
};

/**
 * A formatted time of day cut into its figures and its day period ("10:30",
 * "AM"; "9:00", "오전"), for a narrow column that sets the period under the
 * figures. A 24-hour time has no period.
 */
export const splitDayPeriod = (formatted: string): { time: string; period: string } => {
  const time = formatted.match(/\d{1,2}[:.]\d{2}/)?.[0];
  if (!time) return { time: formatted, period: "" };
  return {
    time,
    period: formatted
      .replace(time, "")
      .replace(/[\s\u202f]+/g, " ")
      .trim(),
  };
};

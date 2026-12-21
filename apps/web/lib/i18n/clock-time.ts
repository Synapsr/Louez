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

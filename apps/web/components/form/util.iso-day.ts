import { format } from "date-fns";

/** The `yyyy-MM-dd` day as a local date, at noon so no time zone moves it; undefined when blank or malformed. */
export const isoDayToDate = (value: string): Date | undefined => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12) : undefined;
};

/** The local day of `date` as `yyyy-MM-dd`, "" when there is none. */
export const dateToIsoDay = (date: Date | undefined): string =>
  date ? format(date, "yyyy-MM-dd") : "";

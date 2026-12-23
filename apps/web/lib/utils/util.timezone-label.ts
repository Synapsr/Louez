import type { CountryTimezone } from "@louez/utils/country-timezone";
import { getCountryName } from "@louez/utils/countries";

import { formatStoreTime } from "@/lib/utils/store-date";

/** Accents and case put aside, to find a place in a sentence. */
const fold = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

interface TimezoneLabelParts {
  /** "Pacific Time": the part to cut short where the label does not fit. */
  name: string;
  /** ", Los Angeles (10:42)" */
  detail: string;
}

/**
 * A time zone as people name it, with its time now: "Pacific Time, Los
 * Angeles (10:42)". The place is the territory's own name overseas, and is
 * left out when the zone's name already says it ("Réunion Time"). A zone this
 * runtime does not know keeps its place alone.
 */
export const getTimezoneLabelParts = (
  { timezone, territory }: CountryTimezone,
  locale: string,
  now: Date,
): TimezoneLabelParts => {
  const city = (timezone.split("/").at(-1) ?? timezone).replaceAll("_", " ");
  const place = territory ? getCountryName(territory, locale) : city;
  try {
    const name =
      new Intl.DateTimeFormat(locale, { timeZone: timezone, timeZoneName: "longGeneric" })
        .formatToParts(now)
        .find((part) => part.type === "timeZoneName")?.value ?? timezone;
    const time = `(${formatStoreTime(now, timezone, locale)})`;
    return {
      name: `${name.charAt(0).toLocaleUpperCase(locale)}${name.slice(1)}`,
      detail: fold(name).includes(fold(place)) ? ` ${time}` : `, ${place} ${time}`,
    };
  } catch {
    return { name: place, detail: "" };
  }
};

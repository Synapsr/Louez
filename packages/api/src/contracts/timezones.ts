import { getCountryTimezones } from "@louez/utils";
import { z } from "zod";

import { apiError } from "../platform/errors";

/**
 * The time zones a store may run on: those of its country and of the
 * country's territories. No database here.
 */

/** Whether a country has time zones, so whether a store's zone can be read from it. */
const isCountry = (code: string): boolean => getCountryTimezones(code).length > 0;

/** The zone a store is created with, or changes to. Whether it belongs to the country is the service's to check. */
export const timezoneField = z.string().trim().min(1).max(64);

export const listTimezonesInput = z.object({
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .refine(isCountry, "Not the code of a country")
    .describe("An ISO 3166-1 alpha-2 code (US)."),
});

export const listTimezonesOutput = z.object({
  country: z.string(),
  /** The one a store of this country gets when none is asked. */
  mainTimezone: z.string(),
  /** Zones that always tell the same time come once: New York also stands for Detroit. */
  timezones: z.array(
    z.object({
      timezone: z.string().describe("The IANA name to send as `timezone` (America/Los_Angeles)."),
      territory: z
        .string()
        .nullable()
        .describe(
          "The ISO code of the overseas territory it is the zone of (RE); null in the country itself.",
        ),
      utcOffset: z.string().describe("Its offset from UTC now (-08:00)."),
    }),
  ),
});

export const timezoneErrors = {
  notInCountry: (timezone: string, country: string) =>
    apiError("BAD_REQUEST", "TIMEZONE_NOT_IN_COUNTRY", {
      message: `${timezone} is not a time zone of ${country}. Take one stores_list_timezones gives for this country.`,
      i18nKey: "errors.timezoneNotInCountry",
      details: {
        timezone,
        country,
        timezones: getCountryTimezones(country).map((zone) => zone.timezone),
      },
    }),
  /** A store set up before stores had a country: its zone cannot be checked against one. */
  countryRequired: () =>
    apiError("BAD_REQUEST", "SETTINGS_INVALID", {
      message: "The store has no country yet: send its country with the time zone.",
      i18nKey: "errors.invalidData",
    }),
} as const;

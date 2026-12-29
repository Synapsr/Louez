import type { Country } from "@louez/utils/countries";

const REQUEST_COUNTRY_HEADERS = [
  "cf-ipcountry",
  "x-vercel-ip-country",
  "cloudfront-viewer-country",
] as const;

export type RequestCountrySource = (typeof REQUEST_COUNTRY_HEADERS)[number];

export interface RequestCountryDetection {
  country: string;
  source: RequestCountrySource;
}

/** The request's country as the edge states it, among the ones offered (`countries`). */
export function detectCountryFromRequestHeaders(
  requestHeaders: Pick<Headers, "get">,
  countries: readonly Country[],
): RequestCountryDetection | null {
  for (const header of REQUEST_COUNTRY_HEADERS) {
    const country = requestHeaders.get(header)?.trim().toUpperCase();

    if (country && countries.some(({ code }) => code === country)) {
      return { country, source: header };
    }
  }

  return null;
}

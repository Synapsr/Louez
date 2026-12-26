import { SUPPORTED_COUNTRIES, type Country } from "./countries";
import { SUPPORTED_CURRENCY_CODES, type SupportedCurrencyCode } from "./currencies";

/** Where a store of an instance can be, and the currencies it can price in. */
export interface StoreRegions {
  countries: readonly Country[];
  currencies: readonly SupportedCurrencyCode[];
}

/** The countries Louez Cloud takes stores from: a commercial choice, not a technical limit. */
const CLOUD_COUNTRY_CODES: ReadonlySet<string> = new Set([
  "AE",
  "AR",
  "AT",
  "AU",
  "BE",
  "BG",
  "BH",
  "BR",
  "CA",
  "CH",
  "CL",
  "CN",
  "CO",
  "CY",
  "CZ",
  "DE",
  "DK",
  "DZ",
  "EE",
  "EG",
  "ES",
  "FI",
  "FR",
  "GB",
  "GR",
  "HK",
  "HR",
  "HU",
  "IE",
  "IL",
  "IN",
  "IT",
  "JO",
  "JP",
  "KE",
  "KR",
  "KW",
  "LT",
  "LU",
  "LV",
  "MA",
  "MC",
  "MT",
  "MX",
  "MY",
  "NL",
  "NO",
  "NZ",
  "OM",
  "PH",
  "PK",
  "PL",
  "PT",
  "RO",
  "SA",
  "SE",
  "SG",
  "SI",
  "SK",
  "TH",
  "TN",
  "TW",
  "US",
  "VN",
  "ZA",
]);

/** The currencies Louez Cloud offers its stores: the ones of its countries. */
const CLOUD_CURRENCY_CODES: ReadonlySet<string> = new Set([
  "AED",
  "ARS",
  "AUD",
  "BHD",
  "BRL",
  "CAD",
  "CHF",
  "CLP",
  "CNY",
  "COP",
  "CZK",
  "DKK",
  "DZD",
  "EGP",
  "EUR",
  "GBP",
  "HKD",
  "HUF",
  "ILS",
  "INR",
  "JOD",
  "JPY",
  "KES",
  "KRW",
  "KWD",
  "MAD",
  "MXN",
  "MYR",
  "NOK",
  "NZD",
  "OMR",
  "PHP",
  "PKR",
  "PLN",
  "RON",
  "SAR",
  "SEK",
  "SGD",
  "THB",
  "TND",
  "TWD",
  "USD",
  "VND",
  "ZAR",
]);

const EVERYWHERE: StoreRegions = {
  countries: SUPPORTED_COUNTRIES,
  currencies: SUPPORTED_CURRENCY_CODES,
};

const CLOUD: StoreRegions = {
  countries: SUPPORTED_COUNTRIES.filter(({ code }) => CLOUD_COUNTRY_CODES.has(code)),
  currencies: SUPPORTED_CURRENCY_CODES.filter((code) => CLOUD_CURRENCY_CODES.has(code)),
};

/**
 * What an instance offers its stores. A self-hosted instance leaves no country and no
 * currency out; Louez Cloud keeps its own list.
 */
export const storeRegions = ({ cloud }: { cloud: boolean }): StoreRegions =>
  cloud ? CLOUD : EVERYWHERE;

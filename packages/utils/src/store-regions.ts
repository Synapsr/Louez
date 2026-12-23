import { SUPPORTED_COUNTRIES, type Country } from "./countries";
import { SUPPORTED_CURRENCY_CODES, type SupportedCurrencyCode } from "./currencies";

/** Where a store of an instance can be, and the currencies it can price in. */
export interface StoreRegions {
  countries: readonly Country[];
  currencies: readonly SupportedCurrencyCode[];
}

/** The countries Louez Cloud takes stores from: a commercial choice, not a technical limit. */
const CLOUD_COUNTRY_CODES: ReadonlySet<string> = new Set([
  "AT",
  "BE",
  "CH",
  "CZ",
  "DE",
  "DK",
  "ES",
  "FI",
  "FR",
  "GB",
  "GR",
  "HR",
  "HU",
  "IE",
  "IT",
  "LU",
  "MC",
  "NL",
  "NO",
  "PL",
  "PT",
  "RO",
  "SE",
  "CA",
  "MX",
  "US",
  "AR",
  "BR",
  "CL",
  "CO",
  "AU",
  "CN",
  "HK",
  "IN",
  "JP",
  "KR",
  "MY",
  "NZ",
  "PH",
  "SG",
  "TH",
  "TW",
  "VN",
  "AE",
  "IL",
  "MA",
  "SA",
  "ZA",
]);

/** The currencies Louez Cloud offers its stores. */
const CLOUD_CURRENCY_CODES: ReadonlySet<string> = new Set([
  "EUR",
  "GBP",
  "CHF",
  "SEK",
  "NOK",
  "DKK",
  "PLN",
  "CZK",
  "HUF",
  "RON",
  "USD",
  "CAD",
  "MXN",
  "BRL",
  "ARS",
  "CLP",
  "COP",
  "AUD",
  "NZD",
  "JPY",
  "CNY",
  "INR",
  "SGD",
  "HKD",
  "KRW",
  "TWD",
  "THB",
  "MYR",
  "PHP",
  "VND",
  "AED",
  "SAR",
  "ILS",
  "ZAR",
  "MAD",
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

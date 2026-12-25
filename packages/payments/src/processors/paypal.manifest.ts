import type { ProcessorManifest } from "../manifest";

export const paypalManifest: ProcessorManifest<"paypal"> = {
  key: "paypal",
  name: "PayPal",
  means: [{ brand: "PayPal" }, "card"],
  deposit: "hold",
  credentials: [
    {
      name: "clientId",
      label: "Client ID",
      secret: false,
      placeholder: "",
      pattern: /^[\w-]{40,}$/,
    },
    {
      name: "clientSecret",
      label: "Client secret",
      secret: true,
      placeholder: "",
      pattern: /^[\w-]{40,}$/,
    },
  ],
  signUpUrl: "https://www.paypal.com/bizsignup/",
  keyUrl: () => "https://developer.paypal.com/dashboard/applications/live",
  keyPath: "Apps & Credentials → Live → REST API apps",
  paymentsUrl: "https://www.paypal.com/unifiedtransactions",
  // developer.paypal.com/reference/currency-codes
  // prettier-ignore
  currencies: new Set([
    "AUD", "BRL", "CAD", "CHF", "CNY", "CZK", "DKK", "EUR", "GBP", "HKD", "HUF", "ILS", "JPY",
    "MXN", "MYR", "NOK", "NZD", "PHP", "PLN", "SEK", "SGD", "THB", "TWD", "USD",
  ]),
  wholeUnits: new Set(["HUF", "TWD"]),
  // developer.paypal.com/platforms/seller-onboarding#country-eligibility, less the
  // "send only" ones, whose sellers cannot receive payments, and Russia, where PayPal closed;
  // with Israel, which only developer.paypal.com/payouts/supported-features names.
  // prettier-ignore
  countries: new Set([
    "US", "GB", "DE", "AD", "AE", "AG", "AL", "AR", "AT", "AU", "BA", "BB", "BE", "BG", "BH",
    "BM", "BR", "BS", "BW", "BZ", "CA", "CH", "CL", "CN", "CO", "CR", "CY", "CZ", "DK", "DM",
    "DO", "DZ", "EC", "EE", "EG", "ES", "FI", "FJ", "FO", "FR", "GD", "GE", "GF", "GI", "GL",
    "GP", "GR", "GT", "HK", "HN", "HR", "HU", "ID", "IE", "IL", "IN", "IS", "IT", "JM", "JO",
    "JP", "KE", "KN", "KR", "KW", "KY", "KZ", "LC", "LI", "LS", "LT", "LU", "LV", "MA", "MC",
    "MD", "MQ", "MT", "MU", "MW", "MX", "MY", "MZ", "NC", "NI", "NL", "NO", "NZ", "OM", "PA",
    "PE", "PF", "PH", "PL", "PT", "PW", "QA", "RE", "RO", "RS", "SA", "SC", "SE", "SG", "SI",
    "SK", "SM", "SN", "SV", "SZ", "TC", "TH", "TT", "TW", "UY", "VE", "VN", "YT", "ZA",
  ]),
  checksWebsite: false,
  beta: true,
};

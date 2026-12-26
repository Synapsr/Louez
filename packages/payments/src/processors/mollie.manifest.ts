import type { ProcessorManifest } from "../manifest";

export const mollieManifest: ProcessorManifest<"mollie"> = {
  key: "mollie",
  name: "Mollie",
  means: [
    "card",
    { brand: "iDEAL", currency: "EUR" },
    { brand: "Bancontact", currency: "EUR" },
    { brand: "PayPal" },
  ],
  deposit: "hold",
  credentials: [
    {
      name: "apiKey",
      label: "Live API key",
      secret: true,
      placeholder: "live_…",
      pattern: /^(live|test)_[A-Za-z0-9]{30,}$/,
    },
  ],
  signUpUrl: "https://my.mollie.com/dashboard/signup",
  keyUrl: () => "https://my.mollie.com/dashboard/developers/api-access-tokens",
  keyPath: "Developers → API keys",
  paymentsUrl: "https://my.mollie.com/dashboard/payments",
  // docs.mollie.com/docs/multicurrency, less ISK, which it takes in whole units only.
  // prettier-ignore
  currencies: new Set([
    "AED", "AUD", "BRL", "CAD", "CHF", "CZK", "DKK", "EUR", "GBP", "HKD", "HUF", "ILS", "JPY",
    "MXN", "MYR", "NOK", "NZD", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TWD", "UAH", "USD",
    "ZAR",
  ]),
  // The European Economic Area, the United Kingdom and Switzerland.
  // prettier-ignore
  countries: new Set([
    "NL", "BE", "DE", "AT", "BG", "CH", "CY", "CZ", "DK", "EE", "ES", "FI", "FR", "GB", "GR",
    "HR", "HU", "IE", "IS", "IT", "LI", "LT", "LU", "LV", "MT", "NO", "PL", "PT", "RO", "SE",
    "SI", "SK",
  ]),
  checksWebsite: true,
  beta: true,
};

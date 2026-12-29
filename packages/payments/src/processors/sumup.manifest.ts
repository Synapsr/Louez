import type { ProcessorManifest } from "../manifest";

export const sumupManifest: ProcessorManifest<"sumup"> = {
  key: "sumup",
  name: "SumUp",
  means: ["card", { brand: "Apple Pay" }, { brand: "Google Pay" }],
  deposit: "refund",
  credentials: [
    {
      name: "apiKey",
      label: "Secret API key",
      secret: true,
      placeholder: "sup_sk_…",
      // `sup_pk_` is the public key of the same page: it opens nothing here.
      pattern: /^sup_sk_[\w-]{16,}$/,
    },
  ],
  signUpUrl: "https://me.sumup.com/signup",
  keyUrl: () => "https://me.sumup.com/settings/api-keys",
  keyPath: "Settings → For Developers → Toolkit → API Keys",
  paymentsUrl: "https://me.sumup.com/sales/transactions",
  // The `Currency` of developer.sumup.com/openapi.json, less HRK, which is gone, and BRL.
  // Brazil's page may offer Boleto, a voucher paid days later that also keeps a checkout
  // from being closed, and a checkout cannot choose its methods.
  // prettier-ignore
  currencies: new Set([
    "CHF", "CLP", "COP", "CZK", "DKK", "EUR", "GBP", "HUF", "NOK", "PLN", "RON", "SEK", "USD",
  ]),
  // developer.sumup.com/developer-resources/glossary/currencies
  wholeUnits: new Set(["COP", "HUF"]),
  // developer.sumup.com/developer-resources/glossary/countries: those of these currencies.
  // prettier-ignore
  countries: new Set([
    "GB", "DE", "FR", "AT", "BE", "BG", "CH", "CL", "CO", "CY", "CZ", "DK", "EE", "ES", "FI",
    "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "NO", "PL", "PT", "RO", "SE",
    "SI", "SK", "US",
  ]),
  checksWebsite: false,
  beta: true,
};

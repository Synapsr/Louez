import type { ProcessorManifest } from "../manifest";

export const swiklyManifest: ProcessorManifest<"swikly"> = {
  key: "swikly",
  name: "Swikly",
  means: ["card"],
  deposit: "imprint",
  depositOnly: true,
  asksProof: true,
  credentials: [
    {
      name: "apiKey",
      label: "API Token",
      secret: true,
      placeholder: "api-…",
      pattern: /^api-[\w-]{20,}$/,
    },
    {
      name: "accountId",
      label: "Account ID",
      secret: false,
      placeholder: "",
      pattern: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,
    },
  ],
  signUpUrl: "https://app.v2.swikly.com/en/register",
  keyUrl: () => "https://app.v2.swikly.com/en/applications-integrations/developer/",
  keyPath: "Apps and Integrations → Developer",
  paymentsUrl: "https://app.v2.swikly.com/en/dashboard",
  // The currencies its application opens an account in; its site publishes no list.
  currencies: new Set(["EUR", "GBP", "CHF", "PLN"]),
  // Nor of the countries: the ones of these currencies, and of the European Economic Area.
  // prettier-ignore
  countries: new Set([
    "FR", "ES", "IT", "AT", "BE", "BG", "CH", "CY", "CZ", "DE", "DK", "EE", "FI", "GB", "GP",
    "GR", "HR", "HU", "IE", "IS", "LI", "LT", "LU", "LV", "MQ", "MT", "NL", "NO", "PL", "PT",
    "RE", "RO", "SE", "SI", "SK",
  ]),
  checksWebsite: false,
  beta: true,
};

import type { ProcessorManifest } from "../manifest";

export const squareManifest: ProcessorManifest<"square"> = {
  key: "square",
  name: "Square",
  means: ["card", { brand: "Apple Pay" }, { brand: "Google Pay" }],
  deposit: "refund",
  credentials: [
    {
      name: "accessToken",
      label: "Production Access token",
      secret: true,
      placeholder: "EAAA…",
      // The page also shows an application id (`sq0idp-…`), which opens nothing.
      pattern: /^EAAA[\w-]{20,}$/,
    },
  ],
  signUpUrl: "https://squareup.com/signup",
  keyUrl: () => "https://developer.squareup.com/apps",
  keyPath: "Credentials → Production",
  paymentsUrl: "https://app.squareup.com/dashboard/sales/transactions",
  // developer.squareup.com/docs/international-development: a location only charges its own
  // country's currency.
  currencies: new Set(["AUD", "CAD", "EUR", "GBP", "JPY", "USD"]),
  countries: new Set(["US", "CA", "GB", "AU", "ES", "FR", "IE", "JP"]),
  checksWebsite: false,
  beta: true,
};

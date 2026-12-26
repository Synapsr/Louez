import type { ProcessorManifest } from "../manifest";

export const chargilyManifest: ProcessorManifest<"chargily"> = {
  key: "chargily",
  name: "Chargily Pay",
  means: [{ brand: "EDAHABIA" }, { brand: "CIB" }],
  deposit: "by_hand",
  credentials: [
    {
      name: "secretKey",
      label: "Secret key",
      secret: true,
      placeholder: "live_sk_…",
      pattern: /^(live|test)_sk_[A-Za-z0-9]{20,}$/,
    },
  ],
  signUpUrl: "https://pay.chargily.com/dashboard/register",
  keyUrl: () => "https://pay.chargily.com/dashboard/developers-corner",
  keyPath: "Developers Corner",
  paymentsUrl: "https://pay.chargily.com/dashboard/payments",
  // dev.chargily.com/pay-v2/api-reference/checkouts/create: dinars, as whole numbers.
  currencies: new Set(["DZD"]),
  wholeUnits: new Set(["DZD"]),
  // dev.chargily.com/pay-v2/introduction: the cards of Algérie Poste and SATIM.
  countries: new Set(["DZ"]),
  checksWebsite: false,
  beta: true,
};

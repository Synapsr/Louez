import type { ProcessorManifest } from "../manifest";

export const tapManifest: ProcessorManifest<"tap"> = {
  key: "tap",
  name: "Tap Payments",
  means: [
    "card",
    { brand: "KNET", currency: "KWD" },
    { brand: "mada", currency: "SAR" },
    { brand: "Benefit", currency: "BHD" },
  ],
  deposit: "hold",
  credentials: [
    {
      name: "secretKey",
      label: "Live - Secret Key",
      secret: true,
      placeholder: "sk_live_…",
      pattern: /^sk_(live|test)_[A-Za-z0-9]{20,}$/,
    },
  ],
  signUpUrl: "https://register.tap.company/",
  keyUrl: () => "https://os.tap.company/",
  keyPath: "Accounts → Operators → Merchant",
  paymentsUrl: "https://os.tap.company/",
  // developers.tap.company/docs/webhook, where each currency has its decimals.
  // prettier-ignore
  currencies: new Set([
    "AED", "BHD", "EGP", "EUR", "GBP", "JOD", "KWD", "OMR", "QAR", "SAR", "USD",
  ]),
  // tap.company/en-kw, and the same page of each country.
  countries: new Set(["KW", "SA", "AE", "BH", "EG", "JO", "OM", "QA"]),
  checksWebsite: false,
  beta: true,
};

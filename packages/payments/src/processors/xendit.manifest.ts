import type { ProcessorManifest } from "../manifest";

export const xenditManifest: ProcessorManifest<"xendit"> = {
  key: "xendit",
  name: "Xendit",
  means: ["card", "bank", { brand: "QRIS", currency: "IDR" }, { brand: "GCash", currency: "PHP" }],
  deposit: "hold",
  credentials: [
    {
      name: "secretKey",
      label: "Secret key",
      secret: true,
      placeholder: "xnd_production_…",
      pattern: /^xnd_(production|development)_[A-Za-z0-9+/=]{20,}$/,
    },
  ],
  signUpUrl: "https://dashboard.xendit.co/register",
  keyUrl: () => "https://dashboard.xendit.co/settings/developers#api-keys",
  keyPath: "Settings → Developers → API Keys → Generate Secret Key",
  paymentsUrl: "https://dashboard.xendit.co/transactions-new",
  // docs.xendit.co/apidocs/create-session, less USD, which no country has for its own.
  currencies: new Set(["IDR", "MYR", "PHP", "SGD", "THB", "VND"]),
  // docs.xendit.co/apidocs/create-transfers: an IDR amount has no decimal point.
  wholeUnits: new Set(["IDR"]),
  // docs.xendit.co/apidocs/create-session: the countries a payment page is made for.
  countries: new Set(["ID", "MY", "PH", "SG", "TH", "VN"]),
  checksWebsite: false,
  beta: true,
};

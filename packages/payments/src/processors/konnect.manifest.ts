import type { ProcessorManifest } from "../manifest";

export const konnectManifest: ProcessorManifest<"konnect"> = {
  key: "konnect",
  name: "Konnect",
  means: ["card", { brand: "e-DINAR", currency: "TND" }],
  deposit: "by_hand",
  credentials: [
    {
      name: "apiKey",
      label: "API key",
      secret: true,
      placeholder: "",
      pattern: /^[0-9a-f]{24}:[A-Za-z0-9_-]{20,}$/,
    },
    {
      name: "walletId",
      label: "Wallet ID",
      secret: false,
      placeholder: "",
      pattern: /^[0-9a-f]{24}$/,
    },
  ],
  signUpUrl: "https://dashboard.konnect.network/register",
  keyUrl: () => "https://dashboard.konnect.network/admin/dashboard",
  keyPath: "Organisation profile → Generate API key",
  paymentsUrl: "https://dashboard.konnect.network/admin/transactions",
  // docs.konnect.network/docs/en/api-integration/endpoints/initiate-payment
  currencies: new Set(["EUR", "TND", "USD"]),
  // konnect.network: a payment facilitator of the Central Bank of Tunisia.
  countries: new Set(["TN"]),
  checksWebsite: false,
  beta: true,
};

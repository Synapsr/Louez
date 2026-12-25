import type { ProcessorManifest } from "../manifest";

/**
 * The permissions a restricted Stripe key needs: its page, the deposit it blocks, and the
 * card's own date for that deposit. Stripe's prefilled form reads them from the address,
 * which its documentation does not describe: the page also shows them.
 */
export const STRIPE_KEY_PERMISSIONS = [
  "rak_checkout_session_write",
  "rak_payment_intent_write",
  "rak_charge_read",
] as const;

export const stripeManifest: ProcessorManifest<"stripe"> = {
  key: "stripe",
  name: "Stripe",
  means: ["card", { brand: "Apple Pay" }, { brand: "Google Pay" }],
  deposit: "hold",
  credentials: [
    {
      name: "apiKey",
      label: "Restricted key",
      secret: true,
      placeholder: "rk_live_…",
      pattern: /^(rk|sk)_(live|test)_[A-Za-z0-9]{16,}$/,
    },
  ],
  signUpUrl: "https://dashboard.stripe.com/register",
  keyUrl: (keyName) =>
    `https://dashboard.stripe.com/apikeys/create?${new URLSearchParams([
      ["name", keyName],
      ...STRIPE_KEY_PERMISSIONS.map((permission, index) => [`permissions[${index}]`, permission]),
    ])}`,
  keyPath: "Developers → API keys → Create restricted key",
  paymentsUrl: "https://dashboard.stripe.com/payments",
  // docs.stripe.com/currencies: what an account of a country in `countries` can charge.
  // prettier-ignore
  currencies: new Set([
    "AED", "AFN", "ALL", "AMD", "ANG", "AOA", "ARS", "AUD", "AWG", "AZN", "BAM", "BBD", "BDT",
    "BIF", "BMD", "BND", "BOB", "BRL", "BSD", "BWP", "BYN", "BZD", "CAD", "CDF", "CHF", "CLP",
    "CNY", "COP", "CRC", "CVE", "CZK", "DJF", "DKK", "DOP", "DZD", "EGP", "ETB", "EUR", "FJD",
    "FKP", "GBP", "GEL", "GIP", "GMD", "GNF", "GTQ", "GYD", "HKD", "HNL", "HTG", "HUF", "IDR",
    "ILS", "INR", "ISK", "JMD", "JPY", "KES", "KGS", "KHR", "KMF", "KRW", "KYD", "KZT", "LAK",
    "LBP", "LKR", "LRD", "LSL", "MAD", "MDL", "MGA", "MKD", "MMK", "MNT", "MOP", "MUR", "MVR",
    "MWK", "MXN", "MYR", "MZN", "NAD", "NGN", "NIO", "NOK", "NPR", "NZD", "PAB", "PEN", "PGK",
    "PHP", "PKR", "PLN", "PYG", "QAR", "RON", "RSD", "RUB", "RWF", "SAR", "SBD", "SCR", "SEK",
    "SGD", "SHP", "SLE", "SOS", "SRD", "STD", "SZL", "THB", "TJS", "TOP", "TRY", "TTD", "TWD",
    "TZS", "UAH", "UGX", "USD", "UYU", "UZS", "VND", "VUV", "WST", "XAF", "XCD", "XCG", "XOF",
    "XPF", "YER", "ZAR", "ZMW",
  ]),
  // prettier-ignore
  countries: new Set([
    "US", "GB", "FR", "AE", "AT", "AU", "BE", "BG", "BR", "CA", "CH", "CY", "CZ", "DE", "DK",
    "EE", "ES", "FI", "GI", "GR", "HK", "HR", "HU", "IE", "IT", "JP", "LI", "LT", "LU", "LV",
    "MT", "MX", "MY", "NL", "NO", "NZ", "PL", "PT", "RO", "SE", "SG", "SI", "SK", "TH",
  ]),
  checksWebsite: false,
  beta: false,
};

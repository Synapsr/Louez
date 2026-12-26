import type { ProcessorManifest } from "../manifest";

/**
 * The permission a restricted Stripe key needs. Stripe's own prefilled form reads it
 * from the address, which its documentation does not describe: the page also names it.
 */
export const STRIPE_KEY_PERMISSION = "rak_checkout_session_write";

export const stripeManifest: ProcessorManifest<"stripe"> = {
  key: "stripe",
  name: "Stripe",
  means: ["card", { brand: "Apple Pay" }, { brand: "Google Pay" }],
  credentials: [
    {
      name: "apiKey",
      label: "Restricted key",
      secret: true,
      placeholder: "rk_live_…",
      pattern: /^(rk|sk)_(live|test)_[A-Za-z0-9]{16,}$/,
    },
  ],
  keyUrl: (keyName) =>
    `https://dashboard.stripe.com/apikeys/create?${new URLSearchParams({
      name: keyName,
      "permissions[0]": STRIPE_KEY_PERMISSION,
    })}`,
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

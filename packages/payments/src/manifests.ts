/**
 * What a store sees of each processor. Plain data and links, with no secret and no
 * network: the dashboard's pages read it in the browser too.
 */
export const PROCESSOR_KEYS = ["stripe", "mollie", "razorpay"] as const;

export type ProcessorKey = (typeof PROCESSOR_KEYS)[number];

export interface CredentialField {
  readonly name: string;
  /** A secret field is never shown again once saved. */
  readonly secret: boolean;
  readonly placeholder: string;
  /** The shape of a value, checked before the processor is asked. */
  readonly pattern: RegExp;
}

export interface ProcessorManifest {
  readonly key: ProcessorKey;
  /** The brand, the same in every language. */
  readonly name: string;
  readonly credentials: readonly CredentialField[];
  /** The store's page at the processor where a key is created, prefilled when it can be. */
  readonly keyUrl: (keyName: string) => string;
  /** The store's payments at the processor, where it refunds them. */
  readonly paymentsUrl: string;
  /** The currencies its hosted page charges. */
  readonly currencies: ReadonlySet<string>;
  /** The countries whose businesses can open an account. */
  readonly countries: ReadonlySet<string>;
  /** The processor only takes payments from the web addresses its account lists. */
  readonly checksWebsite: boolean;
}

/**
 * The permission a restricted Stripe key needs. Stripe's own prefilled form reads it
 * from the address, which its documentation does not describe: the page also names it.
 */
export const STRIPE_KEY_PERMISSION = "rak_checkout_session_write";

const stripe: ProcessorManifest = {
  key: "stripe",
  name: "Stripe",
  credentials: [
    {
      name: "apiKey",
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
    "AE", "AT", "AU", "BE", "BG", "BR", "CA", "CH", "CY", "CZ", "DE", "DK", "EE", "ES", "FI",
    "FR", "GB", "GI", "GR", "HK", "HR", "HU", "IE", "IT", "JP", "LI", "LT", "LU", "LV", "MT",
    "MX", "MY", "NL", "NO", "NZ", "PL", "PT", "RO", "SE", "SG", "SI", "SK", "TH", "US",
  ]),
  checksWebsite: false,
};

const mollie: ProcessorManifest = {
  key: "mollie",
  name: "Mollie",
  credentials: [
    {
      name: "apiKey",
      secret: true,
      placeholder: "live_…",
      pattern: /^(live|test)_[A-Za-z0-9]{20,}$/,
    },
  ],
  keyUrl: () => "https://my.mollie.com/dashboard/developers/api-access-tokens",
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
    "AT", "BE", "BG", "CH", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GB", "GR", "HR",
    "HU", "IE", "IS", "IT", "LI", "LT", "LU", "LV", "MT", "NL", "NO", "PL", "PT", "RO", "SE",
    "SI", "SK",
  ]),
  checksWebsite: true,
};

const razorpay: ProcessorManifest = {
  key: "razorpay",
  name: "Razorpay",
  credentials: [
    {
      name: "keyId",
      secret: false,
      placeholder: "rzp_live_…",
      pattern: /^rzp_(live|test)_[A-Za-z0-9]{8,}$/,
    },
    { name: "keySecret", secret: true, placeholder: "", pattern: /^[A-Za-z0-9]{16,}$/ },
  ],
  keyUrl: () => "https://dashboard.razorpay.com/app/website-app-settings/api-keys",
  paymentsUrl: "https://dashboard.razorpay.com/app/payments",
  currencies: new Set(["INR", "MYR", "SGD", "USD"]),
  countries: new Set(["IN", "MY", "SG", "US"]),
  checksWebsite: true,
};

export const PROCESSOR_MANIFESTS = { stripe, mollie, razorpay } satisfies Record<
  ProcessorKey,
  ProcessorManifest
>;

export const isProcessorKey = (value: string | null | undefined): value is ProcessorKey =>
  PROCESSOR_KEYS.some((key) => key === value);

/** The credentials the manifest asks for, trimmed; null when one is missing or misshapen. */
export function readCredentials(
  manifest: ProcessorManifest,
  values: Readonly<Record<string, string | undefined>>,
): Record<string, string> | null {
  const credentials: Record<string, string> = {};
  for (const { name, pattern } of manifest.credentials) {
    const value = values[name]?.trim() ?? "";
    if (!pattern.test(value)) return null;
    credentials[name] = value;
  }
  return credentials;
}

/** What is shown of a saved key: enough to recognise it, never enough to use it. */
export function credentialHint(
  manifest: ProcessorManifest,
  credentials: Readonly<Record<string, string>>,
): string {
  const shown = manifest.credentials[0];
  const value = shown ? (credentials[shown.name] ?? "") : "";
  const prefix = /^((?:rk_|sk_|rzp_)?(?:live|test)_)/.exec(value)?.[1] ?? "";
  return `${prefix}…${value.slice(-4)}`;
}

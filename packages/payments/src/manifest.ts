/**
 * What a store sees of a processor. Plain data and links, with no secret and no network:
 * the dashboard's pages read it in the browser too. Each processor has its own file,
 * `processors/<key>.manifest.ts`.
 */

/**
 * What a customer pays with. The common ones are translated; a brand (`iDEAL`, `PayPal`)
 * is written the same in every language, and names its currency when it moves only one:
 * Pix means nothing to a store in Chile.
 */
export type PaymentMean =
  | "card"
  | "bank"
  | "mobile_money"
  | { readonly brand: string; readonly currency?: string };

/**
 * What a customer's deposit is on a processor:
 * - `hold`: blocked on their card, with nothing debited;
 * - `imprint`: promised by their card, with nothing blocked nor debited: what the store
 *   keeps is charged later;
 * - `refund`: paid, then given back from Louez;
 * - `by_hand`: paid, then given back on the processor's own site, which offers no call for it.
 */
export type DepositKind = "hold" | "imprint" | "refund" | "by_hand";

export interface CredentialField {
  readonly name: string;
  /** What the processor's own page calls it: the store looks for that word there. */
  readonly label: string;
  /** A secret field is never shown again once saved. */
  readonly secret: boolean;
  readonly placeholder: string;
  /** The shape of a value, checked before the processor is asked. */
  readonly pattern: RegExp;
}

export interface ProcessorManifest<Key extends string = string> {
  readonly key: Key;
  /** The brand, the same in every language. */
  readonly name: string;
  /** What its page takes, the best known first. */
  readonly means: readonly PaymentMean[];
  readonly deposit: DepositKind;
  /** It takes deposits and nothing else: it never opens a store's payments. */
  readonly depositOnly?: true;
  /** It keeps part of a deposit only with a photo or a document that shows why. */
  readonly asksProof?: true;
  readonly credentials: readonly CredentialField[];
  /** Where a business opens its account there. */
  readonly signUpUrl: string;
  /** The store's page at the processor where a key is created, prefilled when it can be. */
  readonly keyUrl: (keyName: string) => string;
  /** Where the key is on the processor's site, in the words of its menus. */
  readonly keyPath: string;
  /** The store's payments at the processor, where it refunds them. */
  readonly paymentsUrl: string;
  /** The currencies its hosted page charges. */
  readonly currencies: ReadonlySet<string>;
  /** The ones of them it only charges in whole units, though they have cents. */
  readonly wholeUnits?: ReadonlySet<string>;
  /** The countries whose businesses can open an account, the main three first: they are named. */
  readonly countries: ReadonlySet<string>;
  /** The processor only takes payments from the web addresses its account lists. */
  readonly checksWebsite: boolean;
  /** Louez has not taken a payment with a real account there yet: the settings say "beta". */
  readonly beta: boolean;
}

/** What a store that prices in `currency` can be paid with there. */
export function meansIn(manifest: ProcessorManifest, currency: string): readonly PaymentMean[] {
  return manifest.means.filter(
    (mean) => typeof mean === "string" || !mean.currency || mean.currency === currency,
  );
}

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
  const prefix = /^(?:[a-z]+_)?(?:live|test)_/i.exec(value)?.[0] ?? "";
  return `${prefix}…${value.slice(-4)}`;
}

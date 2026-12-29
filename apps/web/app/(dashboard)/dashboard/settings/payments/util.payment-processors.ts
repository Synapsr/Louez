import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";
import { PROCESSOR_MANIFESTS, type ProcessorKey } from "@louez/payments/manifests";

export type StoreProcessor = PaymentProcessorsView["processors"][number];

export const PAYMENTS_HREF = "/dashboard/settings/payments";
export const PROCESSORS_HREF = `${PAYMENTS_HREF}/processors`;
export const INSTRUCTIONS_HREF = `${PAYMENTS_HREF}/instructions`;

export const processorHref = (key: ProcessorKey): string => `${PROCESSORS_HREF}/${key}`;
export const processorLogo = (key: ProcessorKey): string => `/payment-processors/${key}.svg`;

/**
 * Worth offering to this store: it charges its currency and takes businesses of its
 * country, or the store has a key there. A key that no longer serves stays in sight, to be
 * used again or removed.
 */
const servesStore = ({ connection, chargesCurrency, opensInCountry }: StoreProcessor): boolean =>
  connection !== null || (chargesCurrency && opensInCountry !== false);

export interface SortedProcessors {
  /** What opens the store's payments now, when it is not Stripe Connect. */
  inUse: StoreProcessor | null;
  /** The others it can use, those it has a key at first. */
  forStore: StoreProcessor[];
  /** Those of other countries. */
  elsewhere: StoreProcessor[];
}

export function sortProcessors({ chosen, processors }: PaymentProcessorsView): SortedProcessors {
  const inUse = processors.find(({ key }) => key === chosen) ?? null;
  const others = processors.filter((processor) => processor !== inUse);
  const forStore = others.filter(servesStore);
  return {
    inUse,
    forStore: [
      ...forStore.filter(({ connection }) => connection),
      ...forStore.filter(({ connection }) => !connection),
    ],
    elsewhere: others.filter((processor) => !servesStore(processor)),
  };
}

const COUNTRIES_NAMED = 3;

/** Where a processor takes businesses, in the reader's language: `Brésil, Mexique, Argentine…`. */
export function countriesOf(key: ProcessorKey, locale: string): string {
  const names = new Intl.DisplayNames(locale, { type: "region" });
  const countries = [...PROCESSOR_MANIFESTS[key].countries];
  const named = countries.slice(0, COUNTRIES_NAMED).map((code) => names.of(code) ?? code);
  return named.join(", ") + (countries.length > COUNTRIES_NAMED ? "…" : "");
}

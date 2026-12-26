import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";
import { isDepositHeld } from "@louez/payments/collector";
import {
  type DepositKind,
  PROCESSOR_MANIFESTS,
  type ProcessorKey,
} from "@louez/payments/manifests";

export type StoreProcessor = PaymentProcessorsView["processors"][number];
/** What a store connects a processor for. */
export type ProcessorUse = "payments" | "deposits";

export const PAYMENTS_HREF = "/dashboard/settings/payments";
export const PROCESSORS_HREF = `${PAYMENTS_HREF}/processors`;
export const INSTRUCTIONS_HREF = `${PAYMENTS_HREF}/instructions`;

/** Where the store picks, then connects, what takes its deposits only. */
export const DEPOSITS_HREF = `${PROCESSORS_HREF}?for=deposits`;

export const processorHref = (key: ProcessorKey, use: ProcessorUse = "payments"): string =>
  `${PROCESSORS_HREF}/${key}${use === "deposits" ? "?for=deposits" : ""}`;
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
  const others = processors.filter(
    (processor) => processor !== inUse && !PROCESSOR_MANIFESTS[processor.key].depositOnly,
  );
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

/** What can open a store's payments: Louez's own Stripe, or a processor connected with its key. */
export interface PaymentService {
  key: "stripe_connect" | ProcessorKey;
  name: string;
  logo: string;
  /** What a deposit is there. */
  deposit: DepositKind;
  /** Null for Louez's own Stripe, which the store joins on Stripe's site. */
  processor: StoreProcessor | null;
  /** It opens the store's payments now. */
  inUse: boolean;
}

const STRIPE_CONNECT: PaymentService = {
  key: "stripe_connect",
  name: PROCESSOR_MANIFESTS.stripe.name,
  logo: processorLogo("stripe"),
  deposit: "hold",
  processor: null,
  inUse: false,
};

const serviceOf = (processor: StoreProcessor, inUse = false): PaymentService => ({
  key: processor.key,
  name: processor.name,
  logo: processorLogo(processor.key),
  deposit: PROCESSOR_MANIFESTS[processor.key].deposit,
  processor,
  inUse,
});

/** The most local one: it knows the store's country best. */
const mostLocal = (services: PaymentService[]): PaymentService | undefined =>
  services.toSorted((a, b) => countriesServed(a) - countriesServed(b))[0];

const countriesServed = ({ processor }: PaymentService): number =>
  processor ? PROCESSOR_MANIFESTS[processor.key].countries.size : 0;

/**
 * What a new store can open its payments with, the one Louez recommends first: its own
 * Stripe where it serves, else the most local processor. One the store already uses stands
 * alone: the settings change it.
 */
export function paymentServices(
  view: PaymentProcessorsView | null,
  { stripeOffered }: { stripeOffered: boolean },
): PaymentService[] {
  const { inUse, forStore } = view ? sortProcessors(view) : { inUse: null, forStore: [] };
  if (inUse) return [serviceOf(inUse, true)];
  const others = view?.canConnect ? forStore.map((processor) => serviceOf(processor)) : [];
  const recommended = stripeOffered ? STRIPE_CONNECT : mostLocal(others);
  return recommended ? [recommended, ...others.filter((service) => service !== recommended)] : [];
}

/**
 * What may take this store's deposits apart from its payments: the services for deposits
 * alone first, then the processors that keep one on the customer's card, for nothing is
 * charged there; and any other the store has a key at.
 */
export function depositProcessors({ chosen, processors }: PaymentProcessorsView): StoreProcessor[] {
  const worth = processors.filter((processor) => {
    const { deposit } = PROCESSOR_MANIFESTS[processor.key];
    return (
      processor.key !== chosen &&
      servesStore(processor) &&
      (isDepositHeld(deposit) || processor.connection !== null)
    );
  });
  const alone = ({ key }: StoreProcessor) => PROCESSOR_MANIFESTS[key].depositOnly === true;
  return [...worth.filter(alone), ...worth.filter((processor) => !alone(processor))];
}

const COUNTRIES_NAMED = 3;

/** Where a processor takes businesses, in the reader's language: `Brésil, Mexique, Argentine…`. */
export function countriesOf(key: ProcessorKey, locale: string): string {
  const names = new Intl.DisplayNames(locale, { type: "region" });
  const countries = [...PROCESSOR_MANIFESTS[key].countries];
  const named = countries.slice(0, COUNTRIES_NAMED).map((code) => names.of(code) ?? code);
  return named.join(", ") + (countries.length > COUNTRIES_NAMED ? "…" : "");
}

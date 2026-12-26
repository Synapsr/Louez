import { takesPayments } from "@louez/payments/collector";
import { PROCESSOR_KEYS, PROCESSOR_MANIFESTS, type ProcessorKey } from "@louez/payments/manifests";

import { env } from "@/env";
import { isConnectConfigured } from "@/lib/stripe/client";

interface ServedStore {
  settings?: { country?: string | null; currency?: string | null } | null;
}

/** It takes businesses of the store's country, and charges its currency. */
const serves = (key: ProcessorKey, { settings }: ServedStore): boolean => {
  const { countries, currencies } = PROCESSOR_MANIFESTS[key];
  const country = settings?.country?.toUpperCase();
  return (
    (!country || countries.has(country)) &&
    currencies.has((settings?.currency || "EUR").toUpperCase())
  );
};

/** Louez's own Stripe can open the store's payments: it is then the one Louez recommends. */
export const offersStripeConnect = (store: ServedStore): boolean =>
  isConnectConfigured() && serves("stripe", store);

/** Something can open the store's payments online once connected: Louez's Stripe, or a processor. */
export const offersOnlinePayments = (store: ServedStore): boolean =>
  offersStripeConnect(store) ||
  // A processor's key is only kept encrypted, and Stripe has none where Louez connects it.
  (Boolean(env.INTEGRATION_ENCRYPTION_KEY) &&
    PROCESSOR_KEYS.some(
      (key) =>
        takesPayments(key) && (key !== "stripe" || !isConnectConfigured()) && serves(key, store),
    ));

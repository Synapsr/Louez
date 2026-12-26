import { storeRegions, type StoreRegions } from "@louez/utils";

import { storeRegionErrors } from "../contracts/stores";

/**
 * The countries and currencies this instance offers its stores: all of them, but on Louez
 * Cloud, which keeps its own list (`storeRegions`). `LOUEZ_BILLING` is read at call time,
 * as apps/web lib/billing/mode.ts does: the prebuilt image honours the runtime value.
 */
export const instanceStoreRegions = (): StoreRegions =>
  storeRegions({ cloud: process.env.LOUEZ_BILLING === "cloud" });

interface StoreRegion {
  country?: string | null;
  currency?: string | null;
}

/**
 * Refuses a country or a currency this instance does not offer. The store's `current` one
 * sent back unchanged is never a new choice: a store keeps what it was set up with.
 */
export function assertStoreRegion(choice: StoreRegion, current: StoreRegion | null): void {
  const { countries, currencies } = instanceStoreRegions();
  const { country, currency } = choice;
  if (
    country != null &&
    country !== current?.country &&
    !countries.some(({ code }) => code === country)
  ) {
    throw storeRegionErrors.countryNotSupported(
      country,
      countries.map(({ code }) => code),
    );
  }
  if (
    currency != null &&
    currency !== current?.currency &&
    !currencies.some((code) => code === currency)
  ) {
    throw storeRegionErrors.currencyNotSupported(currency, currencies);
  }
}

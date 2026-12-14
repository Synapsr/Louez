import { env } from "@/env";

/**
 * reeent's public page for a store, or null when the instance does not publish
 * to reeent. The marketplace redirect is locale-agnostic; `/fr` is its
 * canonical entry. Link to it only once the store's channel is published.
 */
export const buildMarketplaceListingUrl = (storeId: string): string | null =>
  env.MARKETPLACE_URL
    ? new URL(`/fr/go/louez/${storeId}`, env.MARKETPLACE_URL).toString()
    : null;

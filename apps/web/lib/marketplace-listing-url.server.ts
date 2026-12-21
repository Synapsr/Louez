import "server-only";

import { getMarketplaceChannelState } from "@louez/api/services";

import { env } from "@/env";
import { buildMarketplaceListingUrl } from "@/lib/marketplace-listing-url";

/**
 * Public reeent listing of a store published on the marketplace, or null when
 * there is nothing to link to. The channel lookup runs on every dashboard
 * render, so a failure there degrades to "no link" instead of taking the whole
 * dashboard down with it.
 */
export const getMarketplaceListingUrl = async (storeId: string): Promise<string | null> => {
  if (!env.MARKETPLACE_URL) return null;
  try {
    const { channel } = await getMarketplaceChannelState({ storeId });
    if (channel?.status !== "published") return null;
    return buildMarketplaceListingUrl(storeId);
  } catch {
    return null;
  }
};

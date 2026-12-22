import type { MarketplacePort } from "@louez/api/platform/ports/marketplace";

import { env } from "@/env";
import { fetchMarketplaceMatches, inferMarketplaceMatchCity } from "@/lib/marketplace-match";

/** The marketplace's directory and launch offer (packages/api routers/dashboard/marketplace.ts). */
export const marketplacePort: MarketplacePort = {
  launchCohortSize: () => env.REEENT_LAUNCH_COHORT_SIZE,
  directoryMatches: (store) =>
    fetchMarketplaceMatches({
      name: store.name,
      latitude: store.latitude,
      longitude: store.longitude,
      city: inferMarketplaceMatchCity(store.address),
    }),
};

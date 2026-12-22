import type { ReviewBoosterPort } from "@louez/api/platform/ports/review-booster";

import { getPlaceDetails, searchPlaces } from "@/lib/google-places";
import { getStorePlan } from "@/lib/plan-limits";

/** The Review Booster's plan and Google Places (packages/api services/review-booster.ts). */
export const reviewBoosterPort: ReviewBoosterPort = {
  access: async (storeId) => {
    const { features } = await getStorePlan(storeId);
    return { reviews: features.reviewBooster, automation: features.reviewBoosterAutomation };
  },
  searchPlaces,
  placeDetails: getPlaceDetails,
};

import type { GooglePlace, GooglePlaceSearch } from "../../contracts/review-booster";

/** What the Review Booster takes from the app: the store's plan, and Google Places. */
export interface ReviewBoosterPort {
  /** Whether the store's plan has the reviews, and the automatic requests after a return. */
  access: (storeId: string) => Promise<{ reviews: boolean; automation: boolean }>;
  /** The Google listings matching a name, or why Google gave none. */
  searchPlaces: (query: string) => Promise<GooglePlaceSearch>;
  /** A listing's current rating and reviews; null when Google does not have or answer it. */
  placeDetails: (placeId: string) => Promise<GooglePlace | null>;
}

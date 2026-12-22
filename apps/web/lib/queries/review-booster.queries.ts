import { queryOptions } from "@tanstack/react-query";

import { orpc } from "@/lib/orpc/react";

export const reviewBoosterQueries = {
  /** The Google listings matching a name, asked again for every search. */
  searchPlaces: (query: string) =>
    queryOptions({
      ...orpc.dashboard.reviewBooster.searchPlaces.queryOptions({ input: { query } }),
      staleTime: 0,
      retry: false,
    }),
  /** A listing's current rating and review count. */
  placeDetails: (placeId: string) =>
    queryOptions({
      ...orpc.dashboard.reviewBooster.getPlaceDetails.queryOptions({ input: { placeId } }),
      staleTime: 0,
      retry: false,
    }),
};

export const reviewBoosterMutations = {
  updateSettings: () => orpc.dashboard.reviewBooster.updateSettings.mutationOptions(),
  updateTemplate: () => orpc.dashboard.reviewBooster.updateTemplate.mutationOptions(),
};

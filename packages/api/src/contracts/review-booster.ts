import {
  googlePlaceSearchSchema,
  reviewBoosterSettingsSchema,
  reviewBoosterTemplateSchema,
} from "@louez/validations";
import { z } from "zod";

import { apiError } from "../platform/errors";

/** The store's Google reviews: the listing it links, where they show, and the request after a return. */

export const updateReviewBoosterInput = reviewBoosterSettingsSchema;
export const updateReviewBoosterTemplateInput = reviewBoosterTemplateSchema;
export const reviewBoosterWriteOutput = z.object({ ok: z.literal(true) });

export const searchGooglePlacesInput = googlePlaceSearchSchema;
export const googlePlaceSearchResultSchema = z.object({
  placeId: z.string(),
  name: z.string(),
  address: z.string(),
  rating: z.number().optional(),
  reviewCount: z.number().optional(),
  photoUrl: z.string().optional(),
});
export type GooglePlaceSearchResult = z.infer<typeof googlePlaceSearchResultSchema>;
export const searchGooglePlacesOutput = z.object({
  results: z.array(googlePlaceSearchResultSchema),
});

export const getGooglePlaceInput = z.object({ placeId: z.string().min(1) });
export const googlePlaceSchema = z.object({
  placeId: z.string(),
  name: z.string(),
  address: z.string(),
  rating: z.number().nullable(),
  reviewCount: z.number().nullable(),
});
export type GooglePlace = z.infer<typeof googlePlaceSchema>;
export const getGooglePlaceOutput = z.object({ place: googlePlaceSchema.nullable() });

export const reviewBoosterErrors = {
  notInPlan: () =>
    apiError("FORBIDDEN", "REVIEW_BOOSTER_NOT_IN_PLAN", {
      message: "This store's plan does not include it.",
      i18nKey: "errors.featureNotAvailable",
    }),
};

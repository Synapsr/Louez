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

/**
 * Why Google gave no listings for a search: no key on this instance, a key
 * Google refuses, a spent quota, or Google not answering.
 */
export type GooglePlaceSearchFailure = "not_configured" | "denied" | "quota_exceeded" | "temporary";
/** A search's listings, none included, or why Google gave none. */
export type GooglePlaceSearch =
  | { ok: true; results: GooglePlaceSearchResult[] }
  | { ok: false; failure: GooglePlaceSearchFailure };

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
  googlePlacesNotConfigured: () =>
    apiError("CONFLICT", "GOOGLE_PLACES_NOT_CONFIGURED", {
      message:
        "This Louez instance has no Google Places API key (GOOGLE_PLACES_API_KEY), so it cannot search Google listings.",
      i18nKey: "errors.googlePlacesNotConfigured",
    }),
  googlePlacesDenied: () =>
    apiError("CONFLICT", "GOOGLE_PLACES_DENIED", {
      message:
        "Google refused this instance's Places API key: the key is invalid, or the Places API or billing is not enabled on its Google Cloud project.",
      i18nKey: "errors.googlePlacesDenied",
    }),
  googlePlacesQuotaExceeded: () =>
    apiError("TOO_MANY_REQUESTS", "GOOGLE_PLACES_QUOTA_EXCEEDED", {
      message:
        "This instance reached its Google Places quota or billing limit. Check the billing settings of its Google Cloud project, or try again later.",
      i18nKey: "errors.googlePlacesQuotaExceeded",
      retryable: true,
    }),
  googlePlacesUnavailable: () =>
    apiError("CONFLICT", "GOOGLE_PLACES_UNAVAILABLE", {
      message: "Google Places did not answer the search. Try again in a moment.",
      i18nKey: "errors.googlePlacesUnavailable",
      retryable: true,
    }),
};

/** The error for each reason a Google search gave no listings. */
export const googlePlaceSearchErrors = {
  not_configured: reviewBoosterErrors.googlePlacesNotConfigured,
  denied: reviewBoosterErrors.googlePlacesDenied,
  quota_exceeded: reviewBoosterErrors.googlePlacesQuotaExceeded,
  temporary: reviewBoosterErrors.googlePlacesUnavailable,
} satisfies Record<GooglePlaceSearchFailure, () => unknown>;

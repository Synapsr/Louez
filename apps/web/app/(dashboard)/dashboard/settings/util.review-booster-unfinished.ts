import type { ReviewBoosterSettings } from "@louez/types";

/**
 * A Google listing is linked, yet nothing uses it: no thank-you (email or SMS)
 * asks for a review, the storefront shows no reviews and the customer portal
 * asks for none. A store that only shows its reviews is done, not unfinished.
 */
export const isReviewBoosterUnfinished = (settings: ReviewBoosterSettings | null): boolean =>
  Boolean(settings?.googlePlaceId) &&
  !settings?.autoSendThankYouEmail &&
  !settings?.autoSendThankYouSms &&
  !settings?.displayReviewsOnStorefront &&
  !settings?.showReviewPromptInPortal;

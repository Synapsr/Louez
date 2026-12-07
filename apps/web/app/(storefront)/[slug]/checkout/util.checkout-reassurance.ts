import type { ReservationMode } from "./checkout.types";

/** Only show Google rating reassurance on checkout when rating is strong enough. */
export const MIN_CHECKOUT_GOOGLE_RATING = 4.0;

export interface CheckoutGoogleRating {
  rating: number;
  reviewCount: number | null;
}

/**
 * Resolve the non-clickable Google rating reassurance shown in checkout:
 * only when the store's reviews section is enabled and the Google rating is
 * at least 4.0. Zero/negative review counts are normalized to `null`.
 */
export const resolveCheckoutGoogleRating = ({
  reviewsEnabled,
  rating,
  reviewCount,
}: {
  reviewsEnabled: boolean;
  rating: number | null | undefined;
  reviewCount: number | null | undefined;
}): CheckoutGoogleRating | null => {
  if (!reviewsEnabled || typeof rating !== "number" || !Number.isFinite(rating)) {
    return null;
  }
  if (rating < MIN_CHECKOUT_GOOGLE_RATING) {
    return null;
  }
  const normalizedCount =
    typeof reviewCount === "number" && Number.isFinite(reviewCount) && reviewCount > 0
      ? Math.trunc(reviewCount)
      : null;

  return {
    rating,
    reviewCount: normalizedCount,
  };
};

/**
 * Payment method badges only appear when the checkout will actually collect an
 * online payment (payment mode + positive total), never on simple requests.
 */
export const shouldShowCheckoutPaymentBadges = (
  reservationMode: ReservationMode,
  total: number,
): boolean => reservationMode === "payment" && total > 0;

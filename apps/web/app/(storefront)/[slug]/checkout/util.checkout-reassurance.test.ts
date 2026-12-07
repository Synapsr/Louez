import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  resolveCheckoutGoogleRating,
  shouldShowCheckoutPaymentBadges,
} from "./util.checkout-reassurance";

describe("util.checkout-reassurance", () => {
  test("hides Google rating when reviews section is disabled or rating is missing/below 4.0", () => {
    assert.equal(
      resolveCheckoutGoogleRating({ reviewsEnabled: false, rating: 4.9, reviewCount: 106 }),
      null,
    );
    assert.equal(
      resolveCheckoutGoogleRating({ reviewsEnabled: true, rating: null, reviewCount: 106 }),
      null,
    );
    assert.equal(
      resolveCheckoutGoogleRating({ reviewsEnabled: true, rating: 3.9, reviewCount: 42 }),
      null,
    );
  });

  test("returns Google rating when reviews are enabled and rating >= 4.0, omitting zero/missing reviewCount", () => {
    assert.deepEqual(
      resolveCheckoutGoogleRating({ reviewsEnabled: true, rating: 4.9, reviewCount: 106 }),
      { rating: 4.9, reviewCount: 106 },
    );
    assert.deepEqual(
      resolveCheckoutGoogleRating({ reviewsEnabled: true, rating: 4.0, reviewCount: 0 }),
      { rating: 4.0, reviewCount: null },
    );
    assert.deepEqual(
      resolveCheckoutGoogleRating({ reviewsEnabled: true, rating: 4.5, reviewCount: null }),
      { rating: 4.5, reviewCount: null },
    );
  });

  test("shows payment method badges only when online payment mode is active and total > 0", () => {
    assert.equal(shouldShowCheckoutPaymentBadges("payment", 45), true);
    assert.equal(shouldShowCheckoutPaymentBadges("payment", 0), false);
    assert.equal(shouldShowCheckoutPaymentBadges("request", 45), false);
    assert.equal(shouldShowCheckoutPaymentBadges("request", 0), false);
  });
});

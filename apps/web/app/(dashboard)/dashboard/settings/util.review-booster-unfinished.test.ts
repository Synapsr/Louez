import assert from "node:assert/strict";
import { test } from "node:test";

import type { ReviewBoosterSettings } from "@louez/types";

import { isReviewBoosterUnfinished } from "./util.review-booster-unfinished";

const linked = {
  enabled: true,
  googlePlaceId: "place_1",
  autoSendThankYouEmail: false,
  autoSendThankYouSms: false,
  displayReviewsOnStorefront: false,
  showReviewPromptInPortal: false,
} as ReviewBoosterSettings;

test("a linked listing nothing uses is unfinished", () => {
  assert.equal(isReviewBoosterUnfinished(linked), true);
});

test("showing the reviews on the storefront, or asking in the portal, is enough", () => {
  assert.equal(isReviewBoosterUnfinished({ ...linked, displayReviewsOnStorefront: true }), false);
  assert.equal(isReviewBoosterUnfinished({ ...linked, showReviewPromptInPortal: true }), false);
});

test("an automatic thank-you is enough, and no listing means never started", () => {
  assert.equal(isReviewBoosterUnfinished({ ...linked, autoSendThankYouSms: true }), false);
  assert.equal(isReviewBoosterUnfinished({ ...linked, googlePlaceId: null }), false);
  assert.equal(isReviewBoosterUnfinished(null), false);
});

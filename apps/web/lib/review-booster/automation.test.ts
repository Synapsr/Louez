import assert from "node:assert/strict";
import { mock, test } from "node:test";

const stores = ["downgraded", "passive", "entitled"].map((id) => ({
  id,
  slug: id,
  reviewBoosterSettings: {
    enabled: true,
    googlePlaceId: id,
    autoSendThankYouEmail: id !== "passive",
    autoSendThankYouSms: id !== "passive",
    emailDelayHours: 6,
    smsDelayHours: 6,
  },
}));
const getStorePlan = mock.fn(async (id: string) => ({
  features: { reviewBoosterAutomation: id === "entitled" },
}));
const buildReviewUrl = mock.fn((placeId: string) => `https://example.test/${placeId}`);
const limit = mock.fn(async () => []);
const db = {
  query: { stores: { findMany: async () => stores } },
  select: () => ({ from: () => ({ innerJoin: () => ({ where: () => ({ limit }) }) }) }),
};

mock.module("@louez/db", {
  namedExports: {
    db,
    excludeTestReservations: () => undefined,
    reservations: {},
    customers: {},
    reviewRequestLogs: {},
  },
});
mock.module("@/lib/plan-limits", { namedExports: { getStorePlan } });
mock.module("@/lib/google-places", { namedExports: { buildReviewUrl } });
mock.module("@/lib/storefront-url", {
  namedExports: { getStorefrontUrl: () => "https://example.test" },
});
mock.module("@/lib/email/i18n", { namedExports: { getLocaleFromCountry: () => "fr" } });
mock.module("@/lib/email/send", { namedExports: { sendThankYouReviewEmail: assert.fail } });
mock.module("@/lib/sms/send", { namedExports: { sendThankYouReviewSms: assert.fail } });

test("the cron skips old reminders after a downgrade and still processes both entitled channels", async () => {
  const { processReviewRequests } = await import("./automation");
  assert.deepEqual(await processReviewRequests(), {
    processed: 1,
    emailsSent: 0,
    smsSent: 0,
    errors: [],
  });
  assert.deepEqual(
    getStorePlan.mock.calls.map((call) => call.arguments[0]),
    ["downgraded", "entitled"],
  );
  assert.deepEqual(
    buildReviewUrl.mock.calls.map((call) => call.arguments[0]),
    ["entitled"],
  );
  assert.equal(limit.mock.callCount(), 2);
});

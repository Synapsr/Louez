import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { PAY_AS_YOU_GO_PLAN, SELF_HOSTED_PLAN, withExtraFeatures } from "@/lib/plans.shared";

const stores = ["downgraded", "passive", "entitled", "extra"].map((id) => ({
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
// Pay-as-you-go lacks the automation; "entitled" has a plan with it, "extra" has it as
// an extra feature of its pay-as-you-go plan (getStorePlan's merge).
const plans: Record<string, ReturnType<typeof withExtraFeatures>> = {
  downgraded: withExtraFeatures(PAY_AS_YOU_GO_PLAN, []),
  passive: withExtraFeatures(PAY_AS_YOU_GO_PLAN, []),
  entitled: withExtraFeatures(SELF_HOSTED_PLAN, []),
  extra: withExtraFeatures(PAY_AS_YOU_GO_PLAN, ["reviewBoosterAutomation"]),
};
const getStorePlan = mock.fn(async (id: string) => plans[id]);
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

test("the cron skips old reminders after a downgrade and processes both channels of a store with the automation, from its plan or as an extra feature", async () => {
  const { processReviewRequests } = await import("./automation");
  assert.deepEqual(await processReviewRequests(), {
    processed: 2,
    emailsSent: 0,
    smsSent: 0,
    errors: [],
  });
  assert.deepEqual(
    getStorePlan.mock.calls.map((call) => call.arguments[0]),
    ["downgraded", "entitled", "extra"],
  );
  assert.deepEqual(
    buildReviewUrl.mock.calls.map((call) => call.arguments[0]),
    ["entitled", "extra"],
  );
  assert.equal(limit.mock.callCount(), 4);
});

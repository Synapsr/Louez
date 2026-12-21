import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

// A number rented for the voice agent is paid in credits every month: the
// Louez app never rents one, linking a number the store owns stays open. The
// app is told apart by its user agent, as every request from it. Every other
// module is replaced: nothing reaches the provider or the database.

const APP_USER_AGENT = "Mozilla/5.0 (iPhone) Mobile LouezApp/1.0.0 (ios; protocol 1)";
let userAgent = "Mozilla/5.0 (Macintosh) Safari/605.1.15";
let storeLookups = 0;
const provisioned: unknown[] = [];

mock.module("next/headers", {
  namedExports: {
    headers: async () => new Headers({ "user-agent": userAgent }),
    cookies: async () => ({ get: () => undefined }),
  },
});
mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
mock.module("@/env", {
  namedExports: {
    env: { NEXT_PUBLIC_APP_URL: "https://app.louez.test", VOICE_PROVIDER: "twilio" },
  },
});
mock.module("@louez/db", { namedExports: { db: {}, storePhoneNumbers: {}, stores: {} } });
mock.module("@/lib/demo/refuse-on-demo-store", {
  namedExports: { refuseOnDemoStore: async () => null },
});
// No store open: an action that gets past the app's refusal stops here.
mock.module("@/lib/store-context", {
  namedExports: {
    getCurrentStore: async () => {
      storeLookups += 1;
      return null;
    },
  },
});
mock.module("@/lib/plan-limits", { namedExports: { getStorePlan: async () => ({}) } });
mock.module("@/lib/ai/phone/eligibility", { namedExports: { isVoiceAgentConfigured: () => true } });
mock.module("@/lib/ai/phone/number-billing", {
  namedExports: {
    addOneMonthClamped: (date: Date) => date,
    applyNumberRentalDebit: async () => "debited",
    hasNumberRentalFunds: async () => true,
    isNumberRentalEnabled: () => true,
  },
});
mock.module("@/lib/ai/phone/number-release", {
  namedExports: {
    releaseNumberBinding: async () => ({ ok: true }),
    switchVoiceAgentOffWithoutNumber: async () => {},
  },
});
mock.module("@/lib/evlog", { namedExports: { log: { error: () => {} } } });
mock.module("@/lib/voice/client", {
  namedExports: {
    getVoiceProvider: () => ({
      provisionNumber: async (input: unknown) => {
        provisioned.push(input);
        return { e164: "+33100000000", providerNumberId: "PN1" };
      },
    }),
  },
});

// Loaded after the mocks above.
const actions = () => import("./voice-provisioning-actions");

beforeEach(() => {
  userAgent = "Mozilla/5.0 (Macintosh) Safari/605.1.15";
  storeLookups = 0;
  provisioned.length = 0;
});

test("the app cannot rent a number: refused before the store or the provider is reached", async () => {
  userAgent = APP_USER_AGENT;
  const { provisionVoiceNumber } = await actions();
  assert.deepEqual(await provisionVoiceNumber({ phoneNumber: "+33100000000" }), {
    error: "errors.nativeAppPurchaseUnavailable",
  });
  assert.equal(storeLookups, 0);
  assert.deepEqual(provisioned, []);
});

test("a browser's rental goes on to the store's checks", async () => {
  const { provisionVoiceNumber } = await actions();
  assert.deepEqual(await provisionVoiceNumber({ phoneNumber: "+33100000000" }), {
    error: "errors.unauthorized",
  });
  assert.equal(storeLookups, 1);
});

test("the app still links a number the store owns", async () => {
  userAgent = APP_USER_AGENT;
  const { linkVoiceNumber } = await actions();
  assert.deepEqual(await linkVoiceNumber({ phoneNumber: "+33100000000" }), {
    error: "errors.unauthorized",
  });
  assert.equal(storeLookups, 1);
});

import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { isApiError } from "@louez/api/platform/errors";

// Who changes the billing settings, and what the API answers for the billing service: the
// owner of a store the service bills, never platform staff, who only read. The rule itself
// is lib/billing/billing-access.test.ts's; every module is replaced here.

let access: { role: "owner" | "platform_admin" } | null = null;
let answer: unknown = null;
const asked: unknown[][] = [];

mock.module("@/env", { namedExports: { env: { NEXT_PUBLIC_APP_URL: "https://app.louez.test" } } });
mock.module("next-intl/server", { namedExports: { getLocale: async () => "fr" } });
mock.module("@/lib/billing/billing-access", {
  namedExports: { getBillingAccess: async () => access },
});
mock.module("@/lib/billing-sync/pages", {
  namedExports: {
    saveBillingDetails: async (...input: unknown[]) => {
      asked.push(["details", ...input]);
      return answer;
    },
    startCardSetup: async (...input: unknown[]) => {
      asked.push(["card", ...input]);
      return answer;
    },
  },
});

const VIEWER = {
  store: { id: "store_1", role: "owner" as const },
  isPlatformAdmin: false,
  userId: "user_1",
};
const DETAILS = {
  legalName: "Brest Surf",
  email: "compta@brest.test",
  line1: "1 rue du Port",
  line2: "",
  postalCode: "29200",
  city: "Brest",
  state: "",
  country: "FR",
  vatNumber: "",
};
// Loaded once its modules are replaced.
const load = async () => (await import("./billing-settings-port")).billingSettingsPort;

const refusal = async (call: Promise<unknown>) => {
  try {
    await call;
  } catch (error) {
    assert.ok(isApiError(error), String(error));
    return error.data;
  }
  return assert.fail("the call went through");
};

beforeEach(() => {
  access = { role: "owner" };
  answer = null;
  asked.length = 0;
});

test("anyone but the owner of a store the service bills is refused, and nothing is asked of it", async () => {
  const port = await load();
  for (const other of [null, { role: "platform_admin" as const }]) {
    access = other;
    assert.equal((await refusal(port.saveDetails(VIEWER, DETAILS))).code, "PERMISSION_DENIED");
    assert.equal((await refusal(port.openCardSetup(VIEWER))).code, "PERMISSION_DENIED");
  }
  assert.deepEqual(asked, []);
});

test("the owner saves the details, and adds the card on Stripe's page, back to the billing settings", async () => {
  const port = await load();
  answer = { ok: true, value: { saved: true } };
  await port.saveDetails(VIEWER, DETAILS);
  answer = { ok: true, value: { url: "https://checkout.stripe.test/c/1" } };
  assert.deepEqual(await port.openCardSetup(VIEWER), { url: "https://checkout.stripe.test/c/1" });
  assert.deepEqual(asked, [
    ["details", "store_1", "user_1", DETAILS],
    [
      "card",
      "store_1",
      {
        userId: "user_1",
        locale: "fr",
        returnUrl: "https://app.louez.test/dashboard/settings/billing",
      },
    ],
  ]);
});

test("what the service refuses is told apart: fields, a moment, a failure", async () => {
  const port = await load();
  answer = { ok: false, reason: "invalid", fields: ["vatNumber"] };
  assert.deepEqual((await refusal(port.saveDetails(VIEWER, DETAILS))).details, {
    fields: ["vatNumber"],
  });
  for (const [reason, code] of [
    ["failed", "BILLING_SERVICE_FAILED"],
    ["unavailable", "BILLING_SERVICE_UNAVAILABLE"],
    ["store_unknown", "BILLING_SERVICE_UNAVAILABLE"],
  ] as const) {
    answer = { ok: false, reason };
    assert.equal((await refusal(port.saveDetails(VIEWER, DETAILS))).code, code, reason);
    assert.equal((await refusal(port.openCardSetup(VIEWER))).code, code, reason);
  }
});

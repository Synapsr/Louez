import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { apiErrorCode } from "@/lib/orpc/errors";

// The sale of SMS credits: one of the packs on sale only, on a plan that sells
// them, worded in the buyer's language. Stripe is replaced: nothing is created.

let canTopup = true;
let url: string | null = "https://pay.test/1";
const sessions: Array<{ quantity: number; translations: { productName: string } }> = [];

mock.module("@/env", { namedExports: { env: { NEXT_PUBLIC_APP_URL: "https://app.louez.test" } } });
mock.module("@/lib/stripe/sms-topup", {
  namedExports: {
    getSmsTopupPrice: async () => ({ canTopup, priceCents: 12, planSlug: "pro" }),
    createSmsTopupCheckoutSession: async (options: (typeof sessions)[number]) => {
      sessions.push(options);
      return { sessionId: "cs_1", url };
    },
  },
});

const buy = async (quantity: number, locale = "de") => {
  // Loaded after the mocks above.
  const { smsTopupPort } = await import("./sms-topup-port");
  return smsTopupPort.createCheckout({ storeId: "store_1", quantity, locale });
};

beforeEach(() => {
  canTopup = true;
  url = "https://pay.test/1";
  sessions.length = 0;
});

test("a pack on sale opens Stripe's page in the buyer's language", async () => {
  assert.deepEqual(await buy(100), { url: "https://pay.test/1" });
  assert.equal(sessions[0]?.quantity, 100);
  assert.match(sessions[0]?.translations.productName ?? "", /SMS-Aufladung/);
});

test("a language without a wording of its own reads French", async () => {
  await buy(100, "xx");
  assert.match(sessions[0]?.translations.productName ?? "", /Recharge SMS/);
});

test("another quantity, a plan without credits and a page Stripe did not open are refused", async () => {
  const refused = (code: string) => (error: unknown) => apiErrorCode(error) === code;
  await assert.rejects(buy(123), refused("SMS_TOPUP_PACKAGE_INVALID"));
  canTopup = false;
  await assert.rejects(buy(100), refused("SMS_TOPUP_NOT_AVAILABLE"));
  assert.equal(sessions.length, 0);
  canTopup = true;
  url = null;
  await assert.rejects(buy(100), refused("SMS_TOPUP_CHECKOUT_FAILED"));
});

import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { razorpay } from "./razorpay";

const credentials = { keyId: "rzp_live_AbCdEfGh1234", keySecret: "thisIsTheSecretOfTheKey" };
const link = (status: string, extra: object = {}) => ({
  body: {
    id: "plink_KBnb7I424Rc1R9",
    status,
    amount: 12_500,
    amount_paid: 0,
    currency: "INR",
    short_url: "https://rzp.io/i/alaBxs0i",
    payments: [],
    ...extra,
  },
});

const READ = "GET /v1/payment_links/plink_KBnb7I424Rc1R9";
const CLOSE = "POST /v1/payment_links/plink_KBnb7I424Rc1R9/cancel";

const REFUND = "POST /v1/payments/pay_KBnebtRrhTEatJ/refund";
const refunds = (...all: Array<[status: string, amount: number]>) => ({
  body: {
    entity: "collection",
    count: all.length,
    items: all.map(([status, amount], index) => ({ id: `rfnd_${index}`, status, amount })),
  },
});

describeProcessor({
  processor: razorpay,
  credentials,
  secret: credentials.keySecret,
  checkoutId: "plink_KBnb7I424Rc1R9",
  currency: "INR",
  create: { "POST /v1/payment_links": link("created", { payments: null }) },
  opens: "POST /v1/payment_links",
  open: { [READ]: link("created") },
  paid: {
    [READ]: link("paid", {
      amount_paid: 12_500,
      payments: [
        { payment_id: "pay_failed", status: "failed", created_at: 1_661_852_600 },
        { payment_id: "pay_KBnebtRrhTEatJ", status: "captured", created_at: 1_661_852_741 },
      ],
    }),
  },
  closed: [{ [READ]: link("expired") }, { [READ]: link("cancelled") }],
  unknown: { [READ]: link("something_new") },
  close: { calls: { [CLOSE]: { body: {} } }, closes: CLOSE },
  refund: {
    paymentId: "pay_KBnebtRrhTEatJ",
    give: { calls: { [REFUND]: { body: {} } }, asks: REFUND },
    list: {
      "GET /v1/payments/pay_KBnebtRrhTEatJ/refunds": refunds(
        ["processed", 3_000],
        ["pending", 1_000],
        ["failed", 2_000],
        ["something_new", 500],
      ),
    },
  },
});

describe("Razorpay", () => {
  afterEach(() => mock.restoreAll());

  test("asks for one full payment, and lets Louez write to the customer", async () => {
    const sent = fakeApi({ "POST /v1/payment_links": link("created") });
    await razorpay.createCheckout(credentials, checkoutInput("INR"));
    const body = JSON.parse(sent[0]?.body ?? "{}");
    assert.equal(body.amount, 12_500);
    assert.equal(body.accept_partial, false);
    assert.deepEqual(body.notify, { sms: false, email: false });
    assert.equal(
      sent[0]?.headers.get("authorization"),
      `Basic ${btoa(`${credentials.keyId}:${credentials.keySecret}`)}`,
    );
  });

  test("never asks for a page shorter than Razorpay takes", async () => {
    const sent = fakeApi({ "POST /v1/payment_links": link("created") });
    await razorpay.createCheckout(credentials, { ...checkoutInput("INR"), expiresAt: new Date() });
    const { expire_by } = JSON.parse(sent[0]?.body ?? "{}");
    assert.ok(expire_by >= Date.now() / 1000 + 15 * 60);
  });

  test("reads the captured payment, and its key's mode", async () => {
    fakeApi({ "GET /v1/payment_links": { body: { payment_links: [] } } });
    assert.equal((await razorpay.checkAccount(credentials, "INR")).mode, "live");
    const test = { ...credentials, keyId: "rzp_test_AbCdEfGh1234" };
    assert.equal((await razorpay.checkAccount(test, "INR")).mode, "test");
  });
});

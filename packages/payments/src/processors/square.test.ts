import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { ProcessorError } from "../contract";
import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { square } from "./square";

const accessToken = "EAAAthisIsTheTokenOfTheStore_0123456789-abcdefghijklmnopqrstuvwx";
const LINK = "FWT463MU2JIG7S3D";
const ORDER = "C0DMgui6YFmgyURVSRtxr4EShheZY";
const ID = `${LINK}.${ORDER}`;

const location = (extra: object = {}) => ({
  body: {
    location: {
      id: "7WQ0KXC8ZSD90",
      name: "Quay",
      business_name: "Ar Mor Location",
      currency: "EUR",
      country: "FR",
      status: "ACTIVE",
      capabilities: ["CREDIT_CARD_PROCESSING", "AUTOMATIC_TRANSFERS"],
      ...extra,
    },
  },
});
const link = {
  body: {
    payment_link: {
      id: LINK,
      version: 1,
      order_id: ORDER,
      url: "https://square.link/u/jUjglZiR",
      created_at: "2026-12-23T10:00:00Z",
    },
  },
};
const order = (state: string, ...tenders: string[]) => ({
  body: { order: { id: ORDER, state, tenders: tenders.map((id) => ({ id, type: "CARD" })) } },
});
const payment = (id: string, status: string, amount = 12_500) => ({
  body: {
    payment: {
      id,
      status,
      total_money: { amount, currency: "EUR" },
      created_at: "2026-12-23T10:05:00.000Z",
    },
  },
});

const MAIN = "GET /v2/locations/main";
const OPEN = "POST /v2/online-checkout/payment-links";
const READ = `GET /v2/orders/${ORDER}`;
const READ_LINK = `GET /v2/online-checkout/payment-links/${LINK}`;
const CLOSE = `DELETE /v2/online-checkout/payment-links/${LINK}`;

const refund = (id: string, status: string, amount: number) => ({
  body: { refund: { id, status, amount_money: { amount, currency: "EUR" }, payment_id: "pay_1" } },
});
const REFUND = "POST /v2/refunds";

describeProcessor({
  processor: square,
  credentials: { accessToken },
  secret: accessToken,
  checkoutId: ID,
  currency: "EUR",
  create: { [MAIN]: location(), [OPEN]: link },
  opens: OPEN,
  open: { [READ]: order("DRAFT"), [READ_LINK]: link },
  // Paid, an order stays OPEN until the store completes it.
  paid: { [READ]: order("OPEN", "pay_1"), "GET /v2/payments/pay_1": payment("pay_1", "COMPLETED") },
  closed: [
    { [READ]: order("CANCELED") },
    {
      [READ]: order("CANCELED", "pay_1"),
      "GET /v2/payments/pay_1": payment("pay_1", "FAILED"),
    },
  ],
  unknown: { [READ]: order("SOMETHING_NEW"), [READ_LINK]: link },
  close: {
    calls: { [CLOSE]: { body: { id: LINK, cancelled_order_id: ORDER } } },
    closes: CLOSE,
  },
  refund: {
    paymentId: "pay_1",
    give: {
      calls: { [MAIN]: location(), [REFUND]: refund("r_1", "PENDING", 3_000) },
      asks: REFUND,
    },
    list: {
      "GET /v2/payments/pay_1": {
        body: {
          payment: {
            ...payment("pay_1", "COMPLETED").body.payment,
            refund_ids: ["r_1", "r_2", "r_3", "r_4"],
          },
        },
      },
      "GET /v2/refunds/r_1": refund("r_1", "COMPLETED", 3_000),
      "GET /v2/refunds/r_2": refund("r_2", "PENDING", 1_000),
      "GET /v2/refunds/r_3": refund("r_3", "REJECTED", 2_000),
      "GET /v2/refunds/r_4": refund("r_4", "SOMETHING_NEW", 500),
    },
  },
});

describe("Square", () => {
  afterEach(() => mock.restoreAll());

  test("opens a page whose amount nothing changes, paid at once", async () => {
    const sent = fakeApi({ [MAIN]: location(), [OPEN]: link });
    const input = checkoutInput("EUR");
    await square.createCheckout({ accessToken }, input);
    const body = JSON.parse(sent[1]?.body ?? "{}");
    assert.equal(body.idempotency_key, input.reference);
    assert.equal(body.order.reference_id, input.reference);
    assert.equal(body.order.location_id, "7WQ0KXC8ZSD90");
    assert.deepEqual(body.order.line_items, [
      {
        name: input.description,
        quantity: "1",
        base_price_money: { amount: 12_500, currency: "EUR" },
      },
    ]);
    assert.deepEqual(body.order.pricing_options, {
      auto_apply_discounts: false,
      auto_apply_taxes: false,
    });
    assert.equal(body.checkout_options.redirect_url, input.returnUrl);
    assert.equal(body.checkout_options.allow_tipping, false);
    assert.deepEqual(body.checkout_options.accepted_payment_methods, {
      afterpay_clearpay: false,
      bank_account: false,
    });
    assert.ok(sent[1]?.headers.get("square-version"));
  });

  test("only charges the location's own currency", async () => {
    const sent = fakeApi({ [MAIN]: location({ currency: "GBP" }) });
    assert.equal((await square.checkAccount({ accessToken }, "EUR")).pending, "no_payment_method");
    await assert.rejects(
      square.createCheckout({ accessToken }, checkoutInput("EUR")),
      (error) => error instanceof ProcessorError && error.kind === "refused",
    );
    assert.ok(sent.every(({ method }) => method === "GET"));
  });

  test("says what the account still lacks", async () => {
    fakeApi({ [MAIN]: location() });
    assert.deepEqual(await square.checkAccount({ accessToken }, "EUR"), {
      mode: "live",
      name: "Ar Mor Location",
      pending: null,
    });
    mock.restoreAll();
    fakeApi({ [MAIN]: location({ capabilities: [] }) });
    assert.equal(
      (await square.checkAccount({ accessToken }, "EUR")).pending,
      "account_not_verified",
    );
  });

  test("a sandbox token is known by the host that takes it, and stays there", async () => {
    const wrongHost = { status: 401, body: { errors: [{ code: "UNAUTHORIZED" }] } };
    const asked = [wrongHost, location()];
    const sent = fakeApi({ [MAIN]: [...asked, ...asked], [OPEN]: link });
    assert.equal((await square.checkAccount({ accessToken }, "EUR")).mode, "test");
    await square.createCheckout({ accessToken }, checkoutInput("EUR"));
    assert.equal(sent.at(-1)?.url.host, "connect.squareupsandbox.com");
    assert.deepEqual(
      sent.slice(0, 2).map(({ url }) => url.host),
      ["connect.squareup.com", "connect.squareupsandbox.com"],
    );
  });

  test("a live host that does not answer is not a sandbox token", async () => {
    const sent = fakeApi({ [MAIN]: { status: 503 } });
    await assert.rejects(
      square.checkAccount({ accessToken }, "EUR"),
      (error) => error instanceof ProcessorError && error.kind === "unavailable",
    );
    assert.equal(sent.length, 1);
  });

  test("a payment not completed yet is waited for, even once its link is gone", async () => {
    fakeApi({
      [READ]: order("CANCELED", "pay_1"),
      "GET /v2/payments/pay_1": payment("pay_1", "PENDING"),
    });
    assert.deepEqual(await square.readCheckout({ accessToken }, ID), { state: "open", url: null });
  });

  test("an order paid in two parts says all that was taken", async () => {
    fakeApi({
      [READ]: order("OPEN", "gift", "card"),
      "GET /v2/payments/gift": payment("gift", "COMPLETED", 2_500),
      "GET /v2/payments/card": payment("card", "COMPLETED", 10_000),
    });
    const read = await square.readCheckout({ accessToken }, ID);
    assert.equal(read.state === "paid" && read.payment.amountMinor, 12_500);
  });
});

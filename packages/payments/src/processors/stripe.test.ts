import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { ProcessorError } from "../contract";
import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { stripe } from "./stripe";
import { STRIPE_KEY_PERMISSIONS, stripeManifest } from "./stripe.manifest";

const apiKey = "rk_live_51AbCdEfGhIjKlMnOp";
const checkout = (status: string, extra: object = {}) => ({
  body: {
    id: "cs_live_a1b2c3",
    status,
    payment_status: "unpaid",
    payment_intent: null,
    amount_total: 12_500,
    currency: "eur",
    url: status === "open" ? "https://checkout.stripe.com/c/pay/cs_live_a1b2c3" : null,
    ...extra,
  },
});

const SOON = Math.floor(Date.now() / 1000) + 5 * 86_400;
const intent = (status: string, received = 0, card: object = { capture_before: SOON }) => ({
  body: {
    id: "pi_123",
    status,
    amount: 12_500,
    amount_received: received,
    currency: "eur",
    capture_method: "manual",
    latest_charge: { id: "ch_123", payment_method_details: { type: "card", card } },
  },
});

const READ_HOLD = "GET /v1/payment_intents/pi_123";
const READ = "GET /v1/checkout/sessions/cs_live_a1b2c3";
const CLOSE = "POST /v1/checkout/sessions/cs_live_a1b2c3/expire";

describeProcessor({
  processor: stripe,
  credentials: { apiKey },
  secret: apiKey,
  checkoutId: "cs_live_a1b2c3",
  currency: "EUR",
  create: { "POST /v1/checkout/sessions": checkout("open") },
  opens: "POST /v1/checkout/sessions",
  open: { [READ]: checkout("open") },
  paid: { [READ]: checkout("complete", { payment_status: "paid", payment_intent: "pi_123" }) },
  closed: [{ [READ]: checkout("expired") }],
  unknown: { [READ]: checkout("something_new") },
  close: { calls: { [CLOSE]: { body: {} } }, closes: CLOSE },
  hold: {
    holdId: "pi_123",
    create: {
      calls: { "POST /v1/checkout/sessions": checkout("open") },
      asks: "POST /v1/checkout/sessions",
    },
    held: {
      [READ]: checkout("complete", { payment_intent: "pi_123" }),
      [READ_HOLD]: intent("requires_capture"),
    },
    live: { [READ_HOLD]: intent("requires_capture") },
    captured: { [READ_HOLD]: intent("succeeded", 3_000) },
    capturedMinor: 3_000,
    released: [{ [READ_HOLD]: intent("canceled") }],
    unknown: { [READ_HOLD]: intent("something_new") },
    capture: {
      calls: { "POST /v1/payment_intents/pi_123/capture": intent("succeeded", 3_000) },
      asks: "POST /v1/payment_intents/pi_123/capture",
    },
    release: {
      calls: { "POST /v1/payment_intents/pi_123/cancel": intent("canceled") },
      asks: "POST /v1/payment_intents/pi_123/cancel",
    },
  },
});

describe("Stripe by key", () => {
  afterEach(() => mock.restoreAll());

  test("the link opens Stripe's form with the name and its permissions ticked", () => {
    const url = new URL(stripeManifest.keyUrl("Louez - Ar Mor Location"));
    assert.equal(url.origin + url.pathname, "https://dashboard.stripe.com/apikeys/create");
    assert.equal(url.searchParams.get("name"), "Louez - Ar Mor Location");
    STRIPE_KEY_PERMISSIONS.forEach((permission, index) => {
      assert.equal(url.searchParams.get(`permissions[${index}]`), permission);
    });
  });

  test("a key that may not open a page, or end a hold, is refused before it is saved", async () => {
    const page = "POST /v1/checkout/sessions";
    const hold = "POST /v1/payment_intents/pi_louez_key_check/cancel";
    const may = { [page]: { status: 400, body: {} }, [hold]: { status: 404, body: {} } };
    fakeApi(may);
    assert.equal((await stripe.checkAccount({ apiKey }, "EUR")).mode, "live");
    for (const lacking of [page, hold]) {
      mock.restoreAll();
      fakeApi({ ...may, [lacking]: { status: 403, body: { error: {} } } });
      await assert.rejects(
        stripe.checkAccount({ apiKey }, "EUR"),
        (error) => error instanceof ProcessorError && error.kind === "unauthorized",
      );
    }
  });

  test("only a page opened for a deposit blocks the amount, until the card's own date", async () => {
    const sent = fakeApi({ "POST /v1/checkout/sessions": checkout("open") });
    await stripe.createCheckout({ apiKey }, checkoutInput("EUR"));
    await stripe.createCheckout({ apiKey }, { ...checkoutInput("EUR"), hold: true });
    assert.deepEqual(
      sent.map(({ body }) => new URLSearchParams(body).get("payment_intent_data[capture_method]")),
      [null, "manual"],
    );
    mock.restoreAll();
    const session = checkout("complete", { payment_intent: "pi_123" });
    fakeApi({ [READ]: session, [READ_HOLD]: intent("requires_capture") });
    const read = await stripe.readCheckout({ apiKey }, "cs_live_a1b2c3");
    assert.equal(read.state === "held" && read.hold.expiresAt.getTime(), SOON * 1000);
    mock.restoreAll();
    fakeApi({ [READ]: session, [READ_HOLD]: intent("canceled") });
    assert.equal((await stripe.readCheckout({ apiKey }, "cs_live_a1b2c3")).state, "closed");
  });

  test("a session done but not paid is still open", async () => {
    fakeApi({ "GET /v1/checkout/sessions/cs_live_a1b2c3": checkout("complete") });
    assert.equal((await stripe.readCheckout({ apiKey }, "cs_live_a1b2c3")).state, "open");
  });

  test("sends a form Stripe reads", async () => {
    const sent = fakeApi({ "POST /v1/checkout/sessions": checkout("open") });
    await stripe.createCheckout({ apiKey }, checkoutInput("EUR"));
    const form = new URLSearchParams(sent[0]?.body);
    assert.equal(form.get("line_items[0][price_data][unit_amount]"), "12500");
    assert.equal(form.get("line_items[0][price_data][currency]"), "eur");
  });
});

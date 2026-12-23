import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { ProcessorError } from "../contract";
import { PROCESSOR_MANIFESTS, STRIPE_KEY_PERMISSION } from "../manifests";
import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { stripe } from "./stripe";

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

describeProcessor({
  processor: stripe,
  credentials: { apiKey },
  secret: apiKey,
  checkoutId: "cs_live_a1b2c3",
  read: "GET /v1/checkout/sessions/cs_live_a1b2c3",
  close: "POST /v1/checkout/sessions/cs_live_a1b2c3/expire",
  open: checkout("open"),
  paid: checkout("complete", { payment_status: "paid", payment_intent: "pi_123" }),
  closed: [checkout("expired")],
  create: { "POST /v1/checkout/sessions": checkout("open") },
  currency: "EUR",
});

describe("Stripe by key", () => {
  afterEach(() => mock.restoreAll());

  test("the link opens Stripe's form with the name and the one permission ticked", () => {
    const url = new URL(PROCESSOR_MANIFESTS.stripe.keyUrl("Louez - Ar Mor Location"));
    assert.equal(url.origin + url.pathname, "https://dashboard.stripe.com/apikeys/create");
    assert.equal(url.searchParams.get("name"), "Louez - Ar Mor Location");
    assert.equal(url.searchParams.get("permissions[0]"), STRIPE_KEY_PERMISSION);
  });

  test("a key that may not open a page is refused before it is saved", async () => {
    fakeApi({ "POST /v1/checkout/sessions": { status: 400, body: { error: {} } } });
    assert.equal((await stripe.checkAccount({ apiKey }, "EUR")).mode, "live");
    mock.restoreAll();
    fakeApi({ "POST /v1/checkout/sessions": { status: 403, body: { error: {} } } });
    await assert.rejects(
      stripe.checkAccount({ apiKey }, "EUR"),
      (error) => error instanceof ProcessorError && error.kind === "unauthorized",
    );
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

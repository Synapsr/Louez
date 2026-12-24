import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { ProcessorError } from "../contract";
import { checkoutInput, claim, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { paypal } from "./paypal";

const credentials = {
  clientId: "AthisIsTheClientIdOfTheStoreApplication_0123456789-abcdefghijklmnopqrstuvwxyzABCD",
  clientSecret: "EthisIsTheSecretOfTheStoreApplication_0123456789-abcdefghijklmnopqrstuvwxyzABCDEF",
};
const ORDER = "5O190127TN364715T";
const PAGE = `https://www.paypal.com/checkoutnow?token=${ORDER}`;

const amount = (value = "125.00", currency_code = "EUR") => ({ currency_code, value });
const order = (status: string, extra: object = {}) => ({
  body: {
    id: ORDER,
    status,
    links: [
      { href: `https://api-m.paypal.com/v2/checkout/orders/${ORDER}`, rel: "self", method: "GET" },
      ...(status === "COMPLETED" ? [] : [{ href: PAGE, rel: "payer-action", method: "GET" }]),
    ],
    ...extra,
  },
});
const captured = (status: string, value = amount()) => ({
  purchase_units: [
    {
      reference_id: "default",
      payments: {
        captures: [
          { id: "3C679366HH908993F", status, amount: value, create_time: "2026-12-23T10:05:00Z" },
        ],
      },
    },
  ],
});

const HOLD = "0VF52814937998046";
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const authorized = (status: string, days = 29, taken?: string) => ({
  intent: "AUTHORIZE",
  purchase_units: [
    {
      payments: {
        authorizations: [{ id: HOLD, status, amount: amount(), expiration_time: inDays(days) }],
        ...(taken
          ? { captures: [{ id: "7TK53561YB803214S", status: "COMPLETED", amount: amount(taken) }] }
          : {}),
      },
    },
  ],
});
const AUTHORIZE = `POST /v2/checkout/orders/${ORDER}/authorize`;
const TAKE = `POST /v2/payments/authorizations/${HOLD}/capture`;
const VOID = `POST /v2/payments/authorizations/${HOLD}/void`;

const SIGN_IN = "POST /v1/oauth2/token";
const OPEN = "POST /v2/checkout/orders";
const READ = `GET /v2/checkout/orders/${ORDER}`;
const CAPTURE = `POST /v2/checkout/orders/${ORDER}/capture`;
const signedIn = { [SIGN_IN]: { body: { access_token: "A21AAFEpH4", expires_in: 31_668 } } };
const declined = { status: 422, body: { details: [{ issue: "INSTRUMENT_DECLINED" }] } };

const refused = (error: unknown) => error instanceof ProcessorError && error.kind === "refused";

describeProcessor({
  processor: paypal,
  credentials,
  secret: credentials.clientSecret,
  checkoutId: ORDER,
  currency: "EUR",
  create: { ...signedIn, [OPEN]: order("PAYER_ACTION_REQUIRED") },
  opens: OPEN,
  open: { ...signedIn, [READ]: order("PAYER_ACTION_REQUIRED") },
  agreed: { ...signedIn, [READ]: order("APPROVED") },
  paid: { ...signedIn, [READ]: order("COMPLETED", captured("COMPLETED")) },
  closed: [
    { ...signedIn, [READ]: order("VOIDED") },
    { ...signedIn, [READ]: order("COMPLETED", captured("DECLINED")) },
    { ...signedIn, [READ]: order("COMPLETED", captured("FAILED")) },
  ],
  unknown: { ...signedIn, [READ]: order("SOMETHING_NEW") },
  close: null,
  hold: {
    holdId: HOLD,
    create: { calls: { ...signedIn, [OPEN]: order("PAYER_ACTION_REQUIRED") }, asks: OPEN },
    held: { ...signedIn, [READ]: order("COMPLETED", authorized("CREATED")) },
    live: { ...signedIn, [READ]: order("COMPLETED", authorized("CREATED")) },
    captured: {
      ...signedIn,
      [READ]: order("COMPLETED", authorized("PARTIALLY_CAPTURED", 29, "30.00")),
    },
    capturedMinor: 3_000,
    released: [authorized("VOIDED"), authorized("DENIED"), authorized("CREATED", -1)].map(
      (state) => ({ ...signedIn, [READ]: order("COMPLETED", state) }),
    ),
    unknown: { ...signedIn, [READ]: order("COMPLETED", authorized("SOMETHING_NEW")) },
    capture: { calls: { ...signedIn, [TAKE]: { status: 201, body: {} } }, asks: TAKE },
    release: { calls: { ...signedIn, [VOID]: { status: 204 } }, asks: VOID },
  },
});

describe("PayPal", () => {
  afterEach(() => mock.restoreAll());

  test("opens a page that says Pay Now, asks no address and gives both ways back", async () => {
    const sent = fakeApi({ ...signedIn, [OPEN]: order("PAYER_ACTION_REQUIRED") });
    const input = checkoutInput("EUR");
    const opened = await paypal.createCheckout(credentials, input);
    assert.equal(opened.url, PAGE);
    assert.equal(
      sent[0]?.headers.get("authorization"),
      `Basic ${btoa(`${credentials.clientId}:${credentials.clientSecret}`)}`,
    );
    assert.equal(sent[1]?.headers.get("authorization"), "Bearer A21AAFEpH4");
    assert.equal(sent[1]?.headers.get("paypal-request-id"), input.reference);
    const body = JSON.parse(sent[1]?.body ?? "{}");
    assert.equal(body.intent, "CAPTURE");
    assert.deepEqual(body.purchase_units, [
      { custom_id: input.reference, description: input.description, amount: amount() },
    ]);
    assert.deepEqual(body.payment_source.paypal.experience_context, {
      user_action: "PAY_NOW",
      shipping_preference: "NO_SHIPPING",
      landing_page: "NO_PREFERENCE",
      payment_method_preference: "IMMEDIATE_PAYMENT_REQUIRED",
      locale: "fr-FR",
      return_url: input.returnUrl,
      cancel_url: input.cancelUrl,
    });
  });

  test("writes forints and yen with no decimals, and reads them back", async () => {
    for (const [currency, written, minor] of [
      ["HUF", "125", 12_500],
      ["JPY", "12500", 12_500],
    ] as const) {
      const sent = fakeApi({
        ...signedIn,
        [OPEN]: order("PAYER_ACTION_REQUIRED"),
        [READ]: order("COMPLETED", captured("COMPLETED", amount(written, currency))),
      });
      await paypal.createCheckout(credentials, checkoutInput(currency));
      const body = JSON.parse(sent[1]?.body ?? "{}");
      assert.deepEqual(body.purchase_units[0].amount, amount(written, currency));
      const read = await paypal.readCheckout(credentials, ORDER);
      assert.equal(read.state === "paid" && read.payment.amountMinor, minor);
      mock.restoreAll();
    }
  });

  test("sandbox credentials are known by the host that takes them, and stay there", async () => {
    const wrongHost = { status: 401, body: { error: "invalid_client" } };
    const token = signedIn[SIGN_IN];
    const sent = fakeApi({ [SIGN_IN]: [wrongHost, token], [OPEN]: order("PAYER_ACTION_REQUIRED") });
    await paypal.createCheckout(credentials, checkoutInput("EUR"));
    assert.deepEqual(
      sent.map(({ url }) => url.host),
      ["api-m.paypal.com", "api-m.sandbox.paypal.com", "api-m.sandbox.paypal.com"],
    );
    mock.restoreAll();
    fakeApi({ [SIGN_IN]: [wrongHost, token] });
    assert.equal((await paypal.checkAccount(credentials, "EUR")).mode, "test");
    mock.restoreAll();
    fakeApi(signedIn);
    assert.equal((await paypal.checkAccount(credentials, "EUR")).mode, "live");
  });

  test("a live host that does not answer is not a sandbox key", async () => {
    const sent = fakeApi({ [SIGN_IN]: { status: 503 } });
    await assert.rejects(
      paypal.checkAccount(credentials, "EUR"),
      (error) => error instanceof ProcessorError && error.kind === "unavailable",
    );
    assert.equal(sent.length, 1);
  });

  test("an order PayPal keeps from an accepted key is not a wrong key", async () => {
    fakeApi({ ...signedIn, [READ]: { status: 403, body: { name: "NOT_AUTHORIZED" } } });
    await assert.rejects(paypal.readCheckout(credentials, ORDER), refused);
  });

  test("a capture PayPal still holds is waited for, and one refunded since was paid", async () => {
    fakeApi({ ...signedIn, [READ]: order("COMPLETED", captured("PENDING")) });
    assert.deepEqual(await paypal.readCheckout(credentials, ORDER), { state: "open", url: null });
    mock.restoreAll();
    fakeApi({ ...signedIn, [READ]: order("COMPLETED", captured("REFUNDED")) });
    assert.equal((await paypal.readCheckout(credentials, ORDER)).state, "paid");
  });

  test("takes an agreed payment, and asked again finds it taken", async () => {
    const sent = fakeApi({ ...signedIn, [CAPTURE]: order("COMPLETED", captured("COMPLETED")) });
    await paypal.takePayment?.(credentials, ORDER, { hold: false });
    assert.equal(sent.filter(({ url }) => url.pathname.endsWith("/capture")).length, 1);
    mock.restoreAll();
    fakeApi({
      ...signedIn,
      [CAPTURE]: { status: 422, body: { details: [{ issue: "ORDER_ALREADY_CAPTURED" }] } },
      [READ]: order("COMPLETED", captured("COMPLETED")),
    });
    await paypal.takePayment?.(credentials, ORDER, { hold: false });
  });

  test("a deposit agreed to is blocked, not taken, and asked again is found blocked", async () => {
    const opening = fakeApi({ ...signedIn, [OPEN]: order("PAYER_ACTION_REQUIRED") });
    await paypal.createCheckout(credentials, { ...checkoutInput("EUR"), hold: true });
    assert.equal(JSON.parse(opening[1]?.body ?? "{}").intent, "AUTHORIZE");
    mock.restoreAll();
    fakeApi({ ...signedIn, [READ]: order("APPROVED", { intent: "AUTHORIZE" }) });
    assert.deepEqual(await paypal.readCheckout(credentials, ORDER), {
      state: "agreed",
      hold: true,
    });
    mock.restoreAll();
    fakeApi({
      ...signedIn,
      [AUTHORIZE]: { status: 422, body: { details: [{ issue: "ORDER_ALREADY_AUTHORIZED" }] } },
      [READ]: order("COMPLETED", authorized("CREATED")),
    });
    await paypal.takePayment?.(credentials, ORDER, { hold: true });
    mock.restoreAll();
    fakeApi({ ...signedIn, [READ]: order("COMPLETED", authorized("DENIED")) });
    assert.deepEqual(await paypal.readCheckout(credentials, ORDER), { state: "closed" });
  });

  test("a capture takes its amount and ends the hold", async () => {
    const sent = fakeApi({ ...signedIn, [TAKE]: { status: 201, body: {} } });
    const hold = { checkoutId: ORDER, holdId: HOLD, currency: "EUR" };
    await paypal.holds?.capture(credentials, hold, 3_000, claim);
    assert.deepEqual(JSON.parse(sent.at(-1)?.body ?? "{}"), {
      amount: amount("30.00"),
      final_capture: true,
    });
  });

  test("a declined payment is said, and the order may be paid another way", async () => {
    fakeApi({ ...signedIn, [CAPTURE]: declined, [READ]: order("PAYER_ACTION_REQUIRED") });
    await assert.rejects(
      async () => paypal.takePayment?.(credentials, ORDER, { hold: false }),
      refused,
    );
    assert.deepEqual(await paypal.readCheckout(credentials, ORDER), { state: "open", url: PAGE });
  });

  test("a capture with no answer is not taken for a refusal", async () => {
    const sent = fakeApi({ ...signedIn, [CAPTURE]: "no_answer" });
    await assert.rejects(
      async () => paypal.takePayment?.(credentials, ORDER, { hold: false }),
      (error) => error instanceof ProcessorError && error.kind === "unavailable",
    );
    assert.equal(sent.length, 2);
  });
});

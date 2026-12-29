import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { ProcessorError } from "../contract";
import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { mollie } from "./mollie";

const apiKey = "live_dHar4XY7LxsDOtmnkVtjNVWXLSlXsM";
const payment = (status: string, extra: object = {}) => ({
  body: {
    resource: "payment",
    id: "tr_5B8cwPMGnU",
    mode: "live",
    status,
    amount: { currency: "EUR", value: "125.00" },
    _links: {
      self: { href: "https://api.mollie.com/v2/payments/tr_5B8cwPMGnU" },
      ...(status === "open"
        ? { checkout: { href: "https://www.mollie.com/checkout/select-method/5B8cwPMGnU" } }
        : {}),
    },
    ...extra,
  },
});
const methods = (...ids: string[]) => ({
  body: { count: ids.length, _embedded: { methods: ids.map((id) => ({ id })) } },
});

const READ = "GET /v2/payments/tr_5B8cwPMGnU";
const CLOSE = "DELETE /v2/payments/tr_5B8cwPMGnU";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const captures = (...all: Array<[status: string, value: string]>) => ({
  _embedded: {
    captures: all.map(([status, value]) => ({ status, amount: { currency: "EUR", value } })),
  },
});
const CAPTURE = "POST /v2/payments/tr_5B8cwPMGnU/captures";
const RELEASE = "POST /v2/payments/tr_5B8cwPMGnU/release-authorization";

describeProcessor({
  processor: mollie,
  credentials: { apiKey },
  secret: apiKey,
  checkoutId: "tr_5B8cwPMGnU",
  currency: "EUR",
  create: { "GET /v2/methods": methods("creditcard"), "POST /v2/payments": payment("open") },
  opens: "POST /v2/payments",
  open: { [READ]: payment("open") },
  paid: { [READ]: payment("paid", { paidAt: "2026-12-23T10:00:00+00:00" }) },
  closed: ["canceled", "expired", "failed"].map((status) => ({ [READ]: payment(status) })),
  unknown: { [READ]: payment("something_new") },
  close: { calls: { [CLOSE]: { body: {} } }, closes: CLOSE },
  hold: {
    holdId: "tr_5B8cwPMGnU",
    create: {
      calls: {
        "GET /v2/methods": methods("ideal", "creditcard"),
        "POST /v2/payments": payment("open"),
      },
      asks: "POST /v2/payments",
    },
    held: { [READ]: payment("authorized", { captureBefore: inDays(7) }) },
    live: { [READ]: payment("authorized", captures(["failed", "30.00"])) },
    captured: { [READ]: payment("authorized", captures(["pending", "30.00"])) },
    capturedMinor: 3_000,
    released: ["canceled", "expired"].map((status) => ({ [READ]: payment(status) })),
    unknown: { [READ]: payment("something_new") },
    capture: { calls: { [CAPTURE]: { status: 201, body: {} } }, asks: CAPTURE },
    release: { calls: { [RELEASE]: { status: 202 } }, asks: RELEASE },
  },
});

describe("Mollie", () => {
  afterEach(() => mock.restoreAll());

  test("offers the methods that answer at once, never a bank transfer", async () => {
    const sent = fakeApi({
      "GET /v2/methods": methods("banktransfer", "creditcard", "klarna", "ideal"),
      "POST /v2/payments": payment("open"),
    });
    await mollie.createCheckout({ apiKey }, checkoutInput("EUR"));
    const body = JSON.parse(sent[1]?.body ?? "{}");
    assert.deepEqual(body.method, ["creditcard", "ideal"]);
    assert.deepEqual(body.amount, { currency: "EUR", value: "125.00" });
    assert.equal(body.locale, "fr_FR");
    assert.equal(body.webhookUrl, "https://app.example.com/api/webhooks/payments/con_1");
  });

  test("only cards block a deposit, and an account without them says so", async () => {
    const hold = { ...checkoutInput("EUR"), hold: true };
    const sent = fakeApi({
      "GET /v2/methods": methods("creditcard", "ideal"),
      "POST /v2/payments": payment("open"),
    });
    await mollie.createCheckout({ apiKey }, hold);
    const body = JSON.parse(sent[1]?.body ?? "{}");
    assert.deepEqual(body.method, ["creditcard"]);
    assert.equal(body.captureMode, "manual");
    mock.restoreAll();
    fakeApi({ "GET /v2/methods": methods("ideal") });
    await assert.rejects(
      mollie.createCheckout({ apiKey }, hold),
      (error) => error instanceof ProcessorError && error.kind === "refused",
    );
  });

  test("a hold taken on Mollie's own site is taken, whatever its amount", async () => {
    fakeApi({ [READ]: payment("paid") });
    const hold = { checkoutId: "tr_5B8cwPMGnU", holdId: "tr_5B8cwPMGnU", currency: "EUR" };
    assert.deepEqual(await mollie.holds?.read({ apiKey }, hold), {
      state: "captured",
      amountMinor: null,
    });
  });

  test("writes yen with no decimals, and reads them back", async () => {
    const yen = { amount: { currency: "JPY", value: "12500" } };
    const sent = fakeApi({
      "GET /v2/methods": methods("creditcard"),
      "POST /v2/payments": payment("open", yen),
      "GET /v2/payments/tr_5B8cwPMGnU": payment("paid", yen),
    });
    await mollie.createCheckout({ apiKey }, checkoutInput("JPY"));
    assert.equal(JSON.parse(sent[1]?.body ?? "{}").amount.value, "12500");
    const read = await mollie.readCheckout({ apiKey }, "tr_5B8cwPMGnU");
    assert.equal(read.state === "paid" && read.payment.amountMinor, 12_500);
  });

  test("says what the account still lacks", async () => {
    // As Mollie answers: the profile is `live` for its test key too.
    const profile = (status: string) => ({
      body: { name: "Ar Mor Location", mode: "live", status },
    });
    const check = async (key: string, status: string, ...ids: string[]) => {
      fakeApi({ "GET /v2/profiles/me": profile(status), "GET /v2/methods": methods(...ids) });
      const account = await mollie.checkAccount({ apiKey: key }, "EUR");
      mock.restoreAll();
      return account;
    };
    const testKey = apiKey.replace("live_", "test_");
    assert.deepEqual(await check(apiKey, "verified", "ideal"), {
      mode: "live",
      name: "Ar Mor Location",
      pending: null,
    });
    assert.equal((await check(apiKey, "unverified", "ideal")).pending, "account_not_verified");
    assert.deepEqual(await check(testKey, "unverified", "creditcard"), {
      mode: "test",
      name: "Ar Mor Location",
      pending: null,
    });
    assert.equal((await check(testKey, "unverified", "banktransfer")).pending, "no_payment_method");
  });
});

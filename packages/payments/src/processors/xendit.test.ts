import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { ProcessorError } from "../contract";
import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { xendit } from "./xendit";

const secretKey = "xnd_production_P4qDfOss0OCpl8RtKrROHjaQYNCk9dN5";
const PAYMENT_REQUEST = "pr-0800fe40-bb79-47ae-9d1e-e69394d3949c";
const session = (status: string, extra: object = {}) => ({
  body: {
    payment_session_id: "ps-661f87c614802d6c402cd82d",
    status,
    session_type: "PAY",
    currency: "PHP",
    amount: 125,
    country: "PH",
    payment_link_url: "https://xen.to/kGxPCi60",
    payment_id: null,
    latest_payment_request_id: null,
    ...extra,
  },
});
const paymentRequest = (status: string) => ({
  body: {
    payment_request_id: PAYMENT_REQUEST,
    status,
    currency: "PHP",
    request_amount: 125,
    latest_payment_id: status === "SUCCEEDED" ? "py-late" : null,
  },
});
const begun = { latest_payment_request_id: PAYMENT_REQUEST };
const HOLD = "py-1402feb0-bb79-47ae-9d1e-e69394d3949c";
const heldPayment = (status: string, taken?: number) => ({
  body: {
    payment_id: HOLD,
    status,
    currency: "PHP",
    request_amount: 125,
    capture_method: "MANUAL",
    created: new Date().toISOString(),
    captures: taken ? [{ capture_id: "cap-1", capture_amount: taken }] : [],
  },
});
const READ_HOLD = `GET /v3/payments/${HOLD}`;
const TAKE = `POST /v3/payments/${HOLD}/capture`;
const RELEASE = `POST /v3/payments/${HOLD}/cancel`;

const OPEN = "POST /sessions";
const READ = "GET /sessions/ps-661f87c614802d6c402cd82d";
const CLOSE = "POST /sessions/ps-661f87c614802d6c402cd82d/cancel";
const READ_REQUEST = `GET /v3/payment_requests/${PAYMENT_REQUEST}`;
const CLOSE_REQUEST = `POST /v3/payment_requests/${PAYMENT_REQUEST}/cancel`;

describeProcessor({
  processor: xendit,
  credentials: { secretKey },
  secret: secretKey,
  checkoutId: "ps-661f87c614802d6c402cd82d",
  currency: "PHP",
  create: { [OPEN]: session("ACTIVE") },
  opens: OPEN,
  open: { [READ]: session("ACTIVE") },
  paid: { [READ]: session("COMPLETED", { payment_id: "py-ac1fcd3e", ...begun }) },
  closed: [
    { [READ]: session("EXPIRED") },
    { [READ]: session("CANCELED") },
    ...["CANCELED", "EXPIRED", "FAILED"].map((status) => ({
      [READ]: session("EXPIRED", begun),
      [READ_REQUEST]: paymentRequest(status),
    })),
  ],
  unknown: { [READ]: session("SOMETHING_NEW") },
  close: { calls: { [READ]: session("ACTIVE"), [CLOSE]: session("CANCELED") }, closes: CLOSE },
  hold: {
    holdId: HOLD,
    create: { calls: { [OPEN]: session("ACTIVE", { capture_method: "MANUAL" }) }, asks: OPEN },
    held: {
      [READ]: session("COMPLETED", { capture_method: "MANUAL", payment_id: HOLD }),
      [READ_HOLD]: heldPayment("AUTHORIZED"),
    },
    live: { [READ_HOLD]: heldPayment("AUTHORIZED") },
    captured: { [READ_HOLD]: heldPayment("SUCCEEDED", 30) },
    capturedMinor: 3_000,
    released: ["CANCELED", "EXPIRED", "FAILED"].map((status) => ({
      [READ_HOLD]: heldPayment(status),
    })),
    unknown: { [READ_HOLD]: heldPayment("SOMETHING_NEW") },
    capture: { calls: { [TAKE]: heldPayment("SUCCEEDED", 30) }, asks: TAKE },
    release: { calls: { [RELEASE]: heldPayment("CANCELED") }, asks: RELEASE },
  },
});

describe("Xendit", () => {
  afterEach(() => mock.restoreAll());

  const read = (answers: Parameters<typeof fakeApi>[0]) => {
    mock.restoreAll();
    fakeApi(answers);
    return xendit.readCheckout({ secretKey }, "ps-661f87c614802d6c402cd82d");
  };

  test("a page that is over waits for the payment begun on it", async () => {
    for (const status of ["REQUIRES_ACTION", "ACCEPTING_PAYMENTS", "SOMETHING_NEW"]) {
      assert.deepEqual(
        await read({
          [READ]: session("CANCELED", begun),
          [READ_REQUEST]: paymentRequest(status),
        }),
        { state: "open", url: null },
      );
    }
    const late = await read({
      [READ]: session("EXPIRED", begun),
      [READ_REQUEST]: paymentRequest("SUCCEEDED"),
    });
    assert.deepEqual(late, {
      state: "paid",
      payment: { id: "py-late", amountMinor: 12_500, currency: "PHP", paidAt: null },
    });
  });

  test("a deposit asks for a card, and one agreed to late is held, never paid", async () => {
    const sent = fakeApi({ [OPEN]: session("ACTIVE") });
    await xendit.createCheckout({ secretKey }, { ...checkoutInput("PHP"), hold: true });
    const body = JSON.parse(sent[0]?.body ?? "{}");
    assert.equal(body.capture_method, "MANUAL");
    assert.deepEqual(body.allowed_payment_channels, ["CARDS"]);
    const late = await read({
      [READ]: session("EXPIRED", { capture_method: "MANUAL", ...begun }),
      [READ_REQUEST]: { body: { ...paymentRequest("SUCCEEDED").body, latest_payment_id: HOLD } },
      [READ_HOLD]: heldPayment("AUTHORIZED"),
    });
    assert.equal(late.state, "held");
  });

  test("closing also cancels the payment begun, even on a page that ended by itself", async () => {
    const sent = fakeApi({
      [READ]: [session("ACTIVE"), session("EXPIRED", begun)],
      [CLOSE]: session("CANCELED", begun),
      [CLOSE_REQUEST]: { body: {} },
    });
    const calls = () => sent.splice(0).map(({ method, url }) => `${method} ${url.pathname}`);
    await xendit.closeCheckout({ secretKey }, "ps-661f87c614802d6c402cd82d");
    assert.deepEqual(calls(), [READ, CLOSE, CLOSE_REQUEST]);
    await xendit.closeCheckout({ secretKey }, "ps-661f87c614802d6c402cd82d");
    assert.deepEqual(calls(), [READ, CLOSE_REQUEST]);
  });

  test("a page has the country of its currency, and lives as long as Xendit asks", async () => {
    const sent = fakeApi({ [OPEN]: session("ACTIVE", { currency: "IDR" }) });
    await xendit.createCheckout(
      { secretKey },
      { ...checkoutInput("IDR"), amountMinor: 15_000_000, expiresAt: new Date(), locale: "id" },
    );
    const body = JSON.parse(sent[0]?.body ?? "{}");
    assert.equal(body.country, "ID");
    assert.equal(body.amount, 150_000);
    assert.equal(body.locale, "id");
    assert.ok(Date.parse(body.expires_at) >= Date.now() + 10 * 60 * 1000);
    assert.equal(sent[0]?.headers.get("authorization"), `Basic ${btoa(`${secretKey}:`)}`);
    await assert.rejects(
      xendit.createCheckout({ secretKey }, checkoutInput("EUR")),
      (error) => error instanceof ProcessorError && error.kind === "refused",
    );
  });

  test("writes dong with no decimals, and no language Xendit does not speak", async () => {
    const sent = fakeApi({ [OPEN]: session("ACTIVE", { currency: "VND", amount: 12_500 }) });
    await xendit.createCheckout({ secretKey }, checkoutInput("VND"));
    const body = JSON.parse(sent[0]?.body ?? "{}");
    assert.equal(body.amount, 12_500);
    assert.equal(body.locale, undefined);
  });

  test("a key that may not open a page is refused before it is saved", async () => {
    fakeApi({ [OPEN]: { status: 400, body: { error_code: "API_VALIDATION_ERROR" } } });
    assert.equal((await xendit.checkAccount({ secretKey }, "PHP")).mode, "live");
    const testKey = secretKey.replace("production", "development");
    assert.equal((await xendit.checkAccount({ secretKey: testKey }, "PHP")).mode, "test");
    mock.restoreAll();
    fakeApi({ [OPEN]: { status: 403, body: { error_code: "REQUEST_FORBIDDEN_ERROR" } } });
    await assert.rejects(
      xendit.checkAccount({ secretKey }, "PHP"),
      (error) => error instanceof ProcessorError && error.kind === "unauthorized",
    );
  });
});

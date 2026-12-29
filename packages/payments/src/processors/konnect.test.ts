import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { konnect } from "./konnect";

const credentials = {
  apiKey: "6137ad140c181c5eb44a7f88:exampleKeyOfKonnect_-0123456",
  walletId: "5f7a209aeb3f76490ac4a3d1",
};
const ID = "60889219a388f75c94a943ec";
const PAGE = `https://gateway.konnect.network/pay?payment_ref=${ID}`;
const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const opened = { body: { payUrl: PAGE, paymentRef: ID } };
const payment = (status: string, extra: object = {}) => ({
  body: {
    payment: {
      id: ID,
      status,
      amount: 12_500,
      token: "TND",
      expirationDate: inMinutes(30),
      ...extra,
    },
  },
});

const OPEN = "POST /api/v2/payments/init-payment";
const READ = `GET /api/v2/payments/${ID}`;
const WALLET = `GET /api/v2/wallets/${credentials.walletId}/public`;
const wrongKey = { status: 401, body: { errors: [{ code: "AUTHENTICATE_TOKEN_INVALID" }] } };
const incomplete = { status: 422, body: { errors: [{ code: "is_required" }] } };
const notFound = { status: 404, body: { errors: [{ code: "NOT_FOUND" }] } };

describeProcessor({
  processor: konnect,
  credentials,
  secret: credentials.apiKey,
  checkoutId: ID,
  currency: "TND",
  create: { [OPEN]: opened },
  opens: OPEN,
  open: { [READ]: payment("pending") },
  paid: { [READ]: payment("completed") },
  closed: [{ [READ]: payment("pending", { expirationDate: inMinutes(-16) }) }],
  unknown: { [READ]: payment("something_new") },
  close: null,
});

describe("Konnect", () => {
  afterEach(() => mock.restoreAll());

  test("opens one full payment, of the exact amount, that ends when Louez stops waiting", async () => {
    const sent = fakeApi({ [OPEN]: opened });
    await konnect.createCheckout(credentials, checkoutInput("TND"));
    const body = JSON.parse(sent[0]?.body ?? "{}");
    assert.equal(sent[0]?.url.hostname, "api.konnect.network");
    assert.equal(sent[0]?.headers.get("x-api-key"), credentials.apiKey);
    assert.equal(body.receiverWalletId, credentials.walletId);
    assert.equal(body.amount, 12_500);
    assert.equal(body.type, "immediate");
    assert.equal(body.addPaymentFeesToAmount, false);
    assert.equal(body.lifespan, 30);
    // The customer would be sent to it instead of the store.
    assert.ok(!("webhook" in body));
  });

  test("a key of the test host opens there, and its page is read there", async () => {
    const sent = fakeApi({
      [OPEN]: [wrongKey, wrongKey, opened],
      [READ]: [notFound, payment("pending")],
    });
    await konnect.createCheckout(credentials, checkoutInput("TND"));
    assert.equal(sent.at(-1)?.url.hostname, "api.sandbox.konnect.network");
    assert.deepEqual(await konnect.readCheckout(credentials, ID), {
      state: "open",
      url: `https://gateway.sandbox.konnect.network/pay?payment_ref=${ID}`,
    });
  });

  test("an account over its limits is not a wrong key, and a key no host knows is", async () => {
    const sent = fakeApi({ [OPEN]: [{ status: 403, body: {} }, incomplete] });
    const open = () => konnect.createCheckout(credentials, checkoutInput("TND"));
    await assert.rejects(open(), { kind: "refused" });
    assert.ok(sent.every(({ url }) => url.hostname === "api.konnect.network"));
    mock.restoreAll();
    fakeApi({ [OPEN]: wrongKey });
    await assert.rejects(open(), { kind: "unauthorized" });
  });

  test("a page counts as over a while after its end, and a bare day at its end", async () => {
    const stateAt = async (expirationDate: string | undefined) => {
      fakeApi({ [READ]: payment("pending", { expirationDate }) });
      const { state } = await konnect.readCheckout(credentials, ID);
      mock.restoreAll();
      return state;
    };
    assert.equal(await stateAt(inMinutes(-5)), "open");
    assert.equal(await stateAt(new Date().toISOString().slice(0, 10)), "open");
    assert.equal(await stateAt("2020-10-15"), "closed");
    assert.equal(await stateAt("soon"), "open");
    assert.equal(await stateAt(undefined), "open");
  });

  test("says the key's mode, and the wallet's name and verification", async () => {
    const check = async (keys: object[], wallet: object) => {
      fakeApi({ [OPEN]: keys, [WALLET]: { body: wallet } });
      const account = await konnect.checkAccount(credentials, "TND");
      mock.restoreAll();
      return account;
    };
    const name = "Djerba Location";
    assert.deepEqual(await check([incomplete], { name, status: "verified" }), {
      mode: "live",
      name,
      pending: null,
    });
    assert.equal(
      (await check([incomplete], { name, status: "pending" })).pending,
      "account_not_verified",
    );
    assert.deepEqual(await check([wrongKey, incomplete], { name, status: "pending" }), {
      mode: "test",
      name,
      pending: null,
    });
    fakeApi({ [OPEN]: incomplete, [WALLET]: notFound });
    await assert.rejects(konnect.checkAccount(credentials, "TND"), { kind: "refused" });
    mock.restoreAll();
    fakeApi({ [OPEN]: wrongKey });
    await assert.rejects(konnect.checkAccount(credentials, "TND"), { kind: "unauthorized" });
  });
});

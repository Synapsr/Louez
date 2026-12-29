import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { chargily } from "./chargily";

const secretKey = "live_sk_exampleKeyOfChargily00000000000000000";
const ID = "01hj5n7cqpaf0mt2d0xx85tgz8";
const checkout = (status: string) => ({
  body: {
    id: ID,
    entity: "checkout",
    livemode: true,
    amount: 125,
    currency: "dzd",
    fees: 0,
    status,
    checkout_url: `https://pay.chargily.dz/checkouts/${ID}/pay`,
  },
});

const OPEN = "POST /api/v2/checkouts";
const READ = `GET /api/v2/checkouts/${ID}`;
const CLOSE = `POST /api/v2/checkouts/${ID}/expire`;
const BALANCE = "GET /api/v2/balance";
const forbidden = { status: 403, body: { message: "Forbidden" } };
const wrongKey = { status: 401, body: { message: "Unauthenticated." } };
const balance = { body: { entity: "balance", livemode: true, wallets: [] } };

describeProcessor({
  processor: chargily,
  credentials: { secretKey },
  secret: secretKey,
  checkoutId: ID,
  currency: "DZD",
  create: { [OPEN]: checkout("pending") },
  opens: OPEN,
  open: { [READ]: checkout("pending") },
  paid: { [READ]: checkout("paid") },
  closed: ["canceled", "expired", "failed"].map((status) => ({ [READ]: checkout(status) })),
  unknown: { [READ]: checkout("something_new") },
  close: { calls: { [CLOSE]: checkout("expired") }, closes: CLOSE },
});

describe("Chargily", () => {
  afterEach(() => mock.restoreAll());

  test("asks for whole dinars, and has the store pay its fees", async () => {
    const sent = fakeApi({ [OPEN]: checkout("pending") });
    const input = checkoutInput("DZD");
    await chargily.createCheckout({ secretKey }, input);
    const body = JSON.parse(sent[0]?.body ?? "{}");
    assert.equal(body.amount, 125);
    assert.equal(body.currency, "dzd");
    assert.equal(body.chargily_pay_fees_allocation, "merchant");
    assert.equal(body.locale, "fr");
    assert.equal(body.failure_url, input.cancelUrl);
  });

  test("a fraction of a dinar is refused, never rounded", async () => {
    const sent = fakeApi({ [OPEN]: checkout("pending") });
    await assert.rejects(
      chargily.createCheckout({ secretKey }, { ...checkoutInput("DZD"), amountMinor: 12_550 }),
      { kind: "refused" },
    );
    assert.equal(sent.length, 0);
  });

  test("a customer on the bank's page has not finished", async () => {
    fakeApi({ [READ]: checkout("processing") });
    assert.equal((await chargily.readCheckout({ secretKey }, ID)).state, "open");
  });

  test("a page that can no longer be closed is not a wrong key", async () => {
    fakeApi({ [CLOSE]: forbidden, [BALANCE]: balance });
    await assert.rejects(chargily.closeCheckout({ secretKey }, ID), { kind: "refused" });
    mock.restoreAll();
    fakeApi({ [CLOSE]: wrongKey, [BALANCE]: wrongKey });
    await assert.rejects(chargily.closeCheckout({ secretKey }, ID), { kind: "unauthorized" });
  });

  test("a key says its mode, and is read where it belongs", async () => {
    fakeApi({ [BALANCE]: balance });
    assert.equal((await chargily.checkAccount({ secretKey }, "DZD")).mode, "live");
    mock.restoreAll();
    fakeApi({ "GET /test/api/v2/balance": balance });
    const test = { secretKey: secretKey.replace("live_", "test_") };
    assert.equal((await chargily.checkAccount(test, "DZD")).mode, "test");
  });
});

import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { tap } from "./tap";

const secretKey = "sk_live_exampleKeyOfTap000000";
const ID = "chg_TS07A2120261655j5FX2312256";
const PAGE = "https://checkout.tap.company/?mode=page&token=eyJhbGciOiJIUzI1NiJ9";
const charge = (status: string, extra: object = {}) => ({
  body: {
    id: ID,
    object: "charge",
    live_mode: true,
    status,
    amount: 12.5,
    currency: "KWD",
    transaction: {
      created: "1798044921256",
      expiry: { period: 30, type: "MINUTE" },
      amount: 12.5,
      currency: "KWD",
      ...(status === "INITIATED" ? { url: PAGE } : {}),
    },
    activities: [{ status: "INITIATED", created: 1_798_044_921_256 }],
    ...extra,
  },
});

const READ = `GET /v2/charges/${ID}`;
const OPEN = "POST /v2/charges";

describeProcessor({
  processor: tap,
  credentials: { secretKey },
  secret: secretKey,
  checkoutId: ID,
  currency: "KWD",
  create: { [OPEN]: charge("INITIATED") },
  opens: OPEN,
  open: { [READ]: charge("INITIATED") },
  paid: { [READ]: charge("CAPTURED") },
  closed: ["ABANDONED", "CANCELLED", "DECLINED", "FAILED", "RESTRICTED", "TIMEDOUT", "VOID"].map(
    (status) => ({ [READ]: charge(status) }),
  ),
  unknown: { [READ]: charge("SOMETHING_NEW") },
  close: null,
});

describe("Tap", () => {
  afterEach(() => mock.restoreAll());

  const opened = async (input: Partial<ReturnType<typeof checkoutInput>>, currency = "KWD") => {
    const sent = fakeApi({ [OPEN]: charge("INITIATED") });
    await tap.createCheckout({ secretKey }, { ...checkoutInput(currency), ...input });
    mock.restoreAll();
    return { body: JSON.parse(sent[0]?.body ?? "{}"), headers: sent[0]?.headers };
  };

  test("asks for a decimal amount, thousandths of a dinar included", async () => {
    assert.equal((await opened({ amountMinor: 12_345 })).body.amount, 12.345);
    assert.equal((await opened({ amountMinor: 12_345 }, "SAR")).body.amount, 123.45);
  });

  test("the page ends when Louez stops waiting, within what Tap takes", async () => {
    const period = async (minutes: number) =>
      (await opened({ expiresAt: new Date(Date.now() + minutes * 60_000) })).body.transaction
        .expiry;
    assert.deepEqual(await period(30), { period: 30, type: "MINUTE" });
    assert.equal((await period(0)).period, 5);
    assert.equal((await period(180)).period, 60);
  });

  test("offers every means, but cards only where one of them is paid days later", async () => {
    assert.equal((await opened({})).body.source.id, "src_all");
    assert.equal((await opened({}, "EGP")).body.source.id, "src_card");
  });

  test("speaks Arabic or English, the two languages of its page", async () => {
    assert.equal((await opened({ locale: "ar" })).headers?.get("lang_code"), "ar");
    assert.equal((await opened({ locale: "fr" })).headers?.get("lang_code"), "en");
  });

  test("a payment says what the store is owed, not what the bank converted it to", async () => {
    fakeApi({
      [READ]: charge("CAPTURED", {
        amount: 1,
        currency: "USD",
        transaction: { amount: 0.318, currency: "KWD" },
        activities: [
          { status: "INITIATED", created: 1_662_042_581_741 },
          { status: "CAPTURED", created: 1_662_042_606_626 },
        ],
      }),
    });
    assert.deepEqual(await tap.readCheckout({ secretKey }, ID), {
      state: "paid",
      payment: {
        id: ID,
        amountMinor: 100,
        currency: "USD",
        paidAt: new Date(1_662_042_606_626),
      },
    });
  });

  test("an outcome Tap does not know is never called over", async () => {
    fakeApi({ [READ]: charge("UNKNOWN") });
    assert.deepEqual(await tap.readCheckout({ secretKey }, ID), { state: "open", url: null });
  });

  test("a new account, with no charge to list, still proves its key", async () => {
    const list = "POST /v2/charges/list";
    fakeApi({ [list]: { status: 400, body: { errors: [{ code: "1249" }] } } });
    assert.deepEqual(await tap.checkAccount({ secretKey }, "KWD"), {
      mode: "live",
      name: null,
      pending: null,
    });
    mock.restoreAll();
    fakeApi({ [list]: { body: { charges: [] } } });
    const test = { secretKey: "sk_test_exampleKeyOfTap000000" };
    assert.equal((await tap.checkAccount(test, "KWD")).mode, "test");
    mock.restoreAll();
    fakeApi({ [list]: { status: 401, body: { errors: [{ code: "2104" }] } } });
    await assert.rejects(tap.checkAccount({ secretKey }, "KWD"), { kind: "unauthorized" });
  });
});

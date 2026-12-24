import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { ProcessorError } from "../contract";
import { checkoutInput, describeProcessor } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { sumup } from "./sumup";

const apiKey = "sup_sk_MvxmLOl0aBcDeFgHiJkLmNoP";
const ID = "64553e20-3f0e-49e4-8af3-fd0eca86ce91";
const MINUTE = 60 * 1000;
const at = (fromNow: number) => new Date(Date.now() + fromNow).toISOString();

const checkout = (status: string, extra: object = {}) => ({
  body: {
    id: ID,
    status,
    amount: 125,
    currency: "EUR",
    merchant_code: "MCXXXXXX",
    valid_until: at(30 * MINUTE),
    hosted_checkout: { enabled: true },
    hosted_checkout_url: "https://checkout.sumup.com/pay/8f9316a3-cda9-42a9-9771-54d534315676",
    transactions: [],
    ...extra,
  },
});
const transaction = (status: string, extra: object = {}) => ({
  id: "410fc44a-5956-44e1-b5cc-19c6f8d727a4",
  transaction_code: "TEENSK4W2K",
  amount: 125,
  currency: "EUR",
  timestamp: "2026-12-23T10:00:00.876Z",
  status,
  ...extra,
});
const memberships = (...accounts: { id: string; sandbox?: boolean }[]) => ({
  body: {
    total_count: accounts.length,
    items: accounts.map(({ id, sandbox }) => ({
      resource_id: id,
      type: "merchant",
      resource: {
        id,
        type: "merchant",
        name: "Ar Mor Location",
        ...(sandbox === undefined ? {} : { attributes: { sandbox } }),
      },
    })),
  },
});

const ACCOUNTS = "GET /v0.1/memberships";
const OPEN = "POST /v0.1/checkouts";
const READ = `GET /v0.1/checkouts/${ID}`;
const CLOSE = `DELETE /v0.1/checkouts/${ID}`;
const account = memberships({ id: "MCXXXXXX" });

const refused = (error: unknown) => error instanceof ProcessorError && error.kind === "refused";

const UUID = "410fc44a-5956-44e1-b5cc-19c6f8d727a4";
const REFUND = `POST /v1.0/merchants/MCXXXXXX/payments/${UUID}/refunds`;
const TRANSACTION = "GET /v2.1/merchants/MCXXXXXX/transactions";
const paidOut = checkout("PAID", { transactions: [transaction("SUCCESSFUL")] });
const events = (...all: Array<[type: string, status: string, amount: number]>) => ({
  body: {
    ...transaction("SUCCESSFUL"),
    events: all.map(([type, status, amount], index) => ({ id: index + 1, type, status, amount })),
  },
});

describeProcessor({
  processor: sumup,
  credentials: { apiKey },
  secret: apiKey,
  checkoutId: ID,
  currency: "EUR",
  create: { [ACCOUNTS]: account, [OPEN]: checkout("PENDING") },
  opens: OPEN,
  open: { [READ]: checkout("PENDING") },
  paid: {
    [READ]: checkout("PAID", {
      transactions: [transaction("FAILED"), transaction("SUCCESSFUL")],
    }),
  },
  closed: [
    { [READ]: checkout("EXPIRED") },
    {
      [READ]: checkout("FAILED", {
        valid_until: at(-10 * MINUTE),
        transactions: [transaction("FAILED")],
      }),
    },
  ],
  unknown: { [READ]: checkout("SOMETHING_NEW") },
  close: { calls: { [CLOSE]: checkout("EXPIRED") }, closes: CLOSE },
  refund: {
    paymentId: "TEENSK4W2K",
    give: {
      calls: { [ACCOUNTS]: account, [READ]: paidOut, [REFUND]: { status: 201, body: {} } },
      asks: REFUND,
    },
    list: {
      [ACCOUNTS]: account,
      [TRANSACTION]: events(
        ["PAYOUT", "PAID_OUT", 122.5],
        ["REFUND", "REFUNDED", 30],
        ["REFUND", "PENDING", 10],
        ["REFUND", "FAILED", 20],
        ["REFUND", "SOMETHING_NEW", 5],
      ),
    },
  },
});

describe("SumUp", () => {
  afterEach(() => mock.restoreAll());

  test("opens a hosted page that ends by itself, on the key's own account", async () => {
    const sent = fakeApi({ [ACCOUNTS]: account, [OPEN]: checkout("PENDING") });
    const input = checkoutInput("EUR");
    await sumup.createCheckout({ apiKey }, input);
    assert.deepEqual(JSON.parse(sent[1]?.body ?? "{}"), {
      checkout_reference: input.reference,
      amount: 125,
      currency: "EUR",
      merchant_code: "MCXXXXXX",
      description: input.description,
      hosted_checkout: { enabled: true },
      redirect_url: input.returnUrl,
      return_url: input.webhookUrl,
      valid_until: input.expiresAt.toISOString(),
    });
  });

  test("a refund is written in SumUp's own minor units", async () => {
    const refunded = async (currency: string) => {
      const sent = fakeApi({ [ACCOUNTS]: account, [READ]: paidOut, [REFUND]: { status: 201 } });
      const payment = { checkoutId: ID, paymentId: "TEENSK4W2K", currency };
      await sumup.refunds?.give({ apiKey }, { ...payment, amountMinor: 30_000, reference: "ref" });
      mock.restoreAll();
      return JSON.parse(sent.at(-1)?.body ?? "{}");
    };
    assert.deepEqual(await refunded("EUR"), { amount: 30_000 });
    assert.deepEqual(await refunded("HUF"), { amount: 300 });
  });

  test("a refund the account may not give is not a wrong key", async () => {
    fakeApi({ [ACCOUNTS]: account, [READ]: paidOut, [REFUND]: { status: 403, body: {} } });
    const payment = { checkoutId: ID, paymentId: "TEENSK4W2K", currency: "EUR" };
    await assert.rejects(
      async () =>
        sumup.refunds?.give({ apiKey }, { ...payment, amountMinor: 3_000, reference: "ref" }),
      refused,
    );
  });

  test("a declined payment leaves the page open: the customer tries again", async () => {
    fakeApi({ [READ]: checkout("FAILED", { transactions: [transaction("FAILED")] }) });
    const read = await sumup.readCheckout({ apiKey }, ID);
    assert.equal(read.state === "open" && read.url, checkout("FAILED").body.hosted_checkout_url);
  });

  test("a payment still being settled is never called over", async () => {
    fakeApi({ [READ]: checkout("EXPIRED", { transactions: [transaction("PENDING")] }) });
    assert.deepEqual(await sumup.readCheckout({ apiKey }, ID), { state: "open", url: null });
  });

  test("what was taken is told by the code the store searches, even refunded since", async () => {
    fakeApi({ [READ]: checkout("PAID", { transactions: [transaction("REFUNDED")] }) });
    const read = await sumup.readCheckout({ apiKey }, ID);
    assert.equal(read.state === "paid" && read.payment.id, "TEENSK4W2K");
  });

  test("forints are asked for and read back in whole units", async () => {
    const forints = { transactions: [transaction("SUCCESSFUL", { currency: "HUF" })] };
    const sent = fakeApi({
      [ACCOUNTS]: account,
      [OPEN]: checkout("PENDING"),
      [READ]: checkout("PAID", forints),
    });
    await sumup.createCheckout({ apiKey }, checkoutInput("HUF"));
    assert.equal(JSON.parse(sent[1]?.body ?? "{}").amount, 125);
    const read = await sumup.readCheckout({ apiKey }, ID);
    assert.equal(read.state === "paid" && read.payment.amountMinor, 12_500);
  });

  test("a sandbox steps aside for the real account; two real ones are not guessed", async () => {
    const real = memberships({ id: "MTEST", sandbox: true }, { id: "MREAL", sandbox: false });
    const sent = fakeApi({ [ACCOUNTS]: real, [OPEN]: checkout("PENDING") });
    await sumup.createCheckout({ apiKey }, checkoutInput("EUR"));
    assert.equal(JSON.parse(sent[1]?.body ?? "{}").merchant_code, "MREAL");
    for (const accounts of [memberships({ id: "MONE" }, { id: "MTWO" }), memberships()]) {
      mock.restoreAll();
      fakeApi({ [ACCOUNTS]: accounts });
      await assert.rejects(sumup.createCheckout({ apiKey }, checkoutInput("EUR")), refused);
    }
  });

  test("an account SumUp keeps from online payments is not a wrong key", async () => {
    fakeApi({
      [ACCOUNTS]: account,
      [OPEN]: { status: 403, body: { error_message: "checkout_payments_not_allowed" } },
    });
    await assert.rejects(sumup.createCheckout({ apiKey }, checkoutInput("EUR")), refused);
  });

  test("says whether the account is a sandbox, and whether it takes the currency", async () => {
    const check = async (merchant: object, currency: string) => {
      fakeApi({
        [ACCOUNTS]: account,
        "GET /v1/merchants/MCXXXXXX": { body: { default_currency: "EUR", ...merchant } },
      });
      const read = await sumup.checkAccount({ apiKey }, currency);
      mock.restoreAll();
      return read;
    };
    assert.deepEqual(await check({ sandbox: false }, "EUR"), {
      mode: "live",
      name: "Ar Mor Location",
      pending: null,
    });
    assert.equal((await check({ sandbox: true }, "EUR")).mode, "test");
    assert.equal((await check({}, "GBP")).pending, "no_payment_method");
  });
});

import assert from "node:assert/strict";
import { afterEach, describe, mock, test } from "node:test";

import { checkoutInput, describeProcessor, proof } from "../testing/contract-suite";
import { fakeApi } from "../testing/fake-api";
import { ProcessorError } from "../contract";
import { swikly } from "./swikly";

const accountId = "a84f6ed1-a668-86e7-9697-01a2a78ecf94";
const apiKey = "api-7kQ2mZ9xT4vB8nL1cR6wY3pD5sF0gH";
const credentials = { accountId, apiKey };
const DEPOSIT = "2605458E-9AED-8786-A301-01A2A78F86AA";
const REQUEST = "CBEB0DB0-BF0E-8D4A-8CCC-01A2A78F869B";
const FILE = "3bf1b8c4-0328-8b22-bab5-01a2a79108d7";
const checkoutId = `${REQUEST}.EUR`;

// As the sandbox answered on 24 December 2026.
const accounts = {
  body: {
    accounts: [
      { id: accountId.toUpperCase(), tradeName: "QA champs Velos", currency: "EUR", secret: "s" },
    ],
    meta: { currentPage: 1, lastPage: 1, total: 1 },
  },
};
const nextMonth = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
const request = (status: string, reclaimed: object = {}) => ({
  body: {
    request: {
      id: REQUEST,
      link: "https://v2.sandbox.swik.link/FMf0vD7",
      cancelable: status === "Pending",
      deposit: {
        id: DEPOSIT,
        requestId: REQUEST,
        amount: 12_500,
        status,
        expirationDate: status === "Pending" || status === "Canceled" ? null : nextMonth,
        reclaimSummary: {
          reclaimableAmount: 0,
          scheduledRequestedAmount: 0,
          pendingRequestedAmount: 0,
          pendingReclaimedAmount: 0,
          reclaimedAmount: 0,
          irrecoverableAmount: 0,
          ...reclaimed,
        },
      },
    },
  },
});

const ACCOUNT = `/v1/accounts/${accountId}`;
const READ = `GET ${ACCOUNT}/requests/${REQUEST}`;
const ask = (action: string) => `POST ${ACCOUNT}/requests/${REQUEST}/${action}`;
const OPEN = `POST ${ACCOUNT}/requests`;
const create = { "GET /v1/accounts": accounts, [OPEN]: request("Pending") };

describeProcessor({
  processor: swikly,
  credentials,
  secret: apiKey,
  checkoutId,
  currency: "EUR",
  create,
  opens: OPEN,
  open: { [READ]: request("Pending") },
  paid: null,
  closed: ["Canceled", "Expired", "ExpiredWithoutAcceptance", "Released"].map((status) => ({
    [READ]: request(status),
  })),
  unknown: { [READ]: request("Initialized") },
  close: {
    calls: { [READ]: request("Pending"), [ask("cancel")]: request("Canceled") },
    closes: ask("cancel"),
  },
  hold: {
    holdId: DEPOSIT,
    create: { calls: create, asks: OPEN },
    held: { [READ]: request("Accepted") },
    live: { [READ]: request("Accepted") },
    collecting: { [READ]: request("Accepted", { pendingRequestedAmount: 3_000 }) },
    captured: { [READ]: request("Accepted", { reclaimedAmount: 3_000 }) },
    capturedMinor: 3_000,
    released: ["Released", "Expired"].map((status) => ({ [READ]: request(status) })),
    unknown: { [READ]: request("Under review") },
    capture: {
      calls: {
        [READ]: request("Accepted"),
        [`POST ${ACCOUNT}/files`]: { body: { file: { id: FILE, url: "https://files.test/1" } } },
        [ask("create_reclaim")]: request("Accepted", { pendingRequestedAmount: 3_000 }),
      },
      asks: ask("create_reclaim"),
    },
    release: {
      calls: { [READ]: request("Accepted"), [ask("release")]: request("Released") },
      asks: ask("release"),
    },
  },
});

describe("Swikly", () => {
  afterEach(() => mock.restoreAll());

  test("asks a card imprint for the rental's days, and writes to no one", async () => {
    const sent = fakeApi(create);
    await swikly.createCheckout(credentials, {
      ...checkoutInput("EUR"),
      hold: true,
      customer: { email: "camille@example.com", name: "Camille de la Tour", phone: "+33612345678" },
      rental: { from: "2099-01-12", to: "2099-01-14" },
    });
    assert.deepEqual(JSON.parse(sent[1]?.body ?? "{}"), {
      description: "Reservation #2026-0042",
      language: "fr",
      freeText: "pay_louez_0123456789a",
      firstName: "Camille",
      lastName: "de la Tour",
      email: "camille@example.com",
      phoneNumber: "+33612345678",
      redirectUrl: "https://shop.example.com/checkout/return?reservation=res_1&payment=pay_1",
      sendEmail: false,
      sendSms: false,
      deposit: { startDate: "2099-01-12", endDate: "2099-01-14", amount: 12_500 },
    });
  });

  test("a rental already begun is covered from today", async () => {
    const sent = fakeApi(create);
    await swikly.createCheckout(credentials, {
      ...checkoutInput("EUR"),
      hold: true,
      rental: { from: "2020-01-12", to: "2020-01-14" },
    });
    const today = new Date().toISOString().slice(0, 10);
    const { startDate, endDate } = JSON.parse(sent[1]?.body ?? "{}").deposit;
    assert.deepEqual([startDate, endDate], [today, today]);
  });

  test("takes no payment, nor a deposit in another currency than its account's", async () => {
    for (const input of [checkoutInput("EUR"), { ...checkoutInput("GBP"), hold: true }]) {
      const sent = fakeApi(create);
      await assert.rejects(swikly.createCheckout(credentials, input));
      assert.equal(sent.length, 1);
      mock.restoreAll();
    }
  });

  test("an account with no request left is a refusal, and the log says which", async () => {
    // As the sandbox answered on 24 December 2026.
    const body = {
      code: "ERR_ACC_FREE_QUOTA_REACHED",
      message: "You have already used all your free authorized requests.",
    };
    fakeApi({ ...create, [OPEN]: { status: 400, body } });
    await assert.rejects(
      swikly.createCheckout(credentials, { ...checkoutInput("EUR"), hold: true }),
      (error) =>
        error instanceof ProcessorError &&
        error.kind === "refused" &&
        error.message === `swikly ${OPEN}: 400 ERR_ACC_FREE_QUOTA_REACHED`,
    );
  });

  test("the proof goes first, and the claim names it", async () => {
    const sent = fakeApi({
      [READ]: request("Accepted"),
      [`POST ${ACCOUNT}/files`]: { body: { file: { id: FILE } } },
      [ask("create_reclaim")]: request("Accepted"),
    });
    const hold = { checkoutId, holdId: DEPOSIT, currency: "EUR" };
    await swikly.holds?.capture(credentials, hold, 3_000, { reason: "Bent wheel", proof });
    assert.deepEqual(JSON.parse(sent.at(-1)?.body ?? "{}"), {
      target: "deposit",
      amount: 3_000,
      reason: "Bent wheel",
      files: [FILE],
    });
    // `fetch` writes a file's type with its boundary: none is said here.
    assert.equal(sent.at(-2)?.headers.get("content-type"), null);
  });

  test("what it could not get back is a claim that ended with nothing", async () => {
    fakeApi({ [READ]: request("Accepted", { irrecoverableAmount: 3_000 }) });
    const hold = { checkoutId, holdId: DEPOSIT, currency: "EUR" };
    assert.deepEqual(await swikly.holds?.read(credentials, hold), {
      state: "captured",
      amountMinor: 0,
    });
  });

  test("the account is the one named, on the host its key belongs to", async () => {
    const sent = fakeApi({ "GET /v1/accounts": [{ status: 401 }, accounts] });
    assert.deepEqual(await swikly.checkAccount(credentials, "EUR"), {
      mode: "test",
      name: "QA champs Velos",
      pending: null,
    });
    assert.deepEqual(
      sent.map(({ url }) => url.host),
      ["api.v2.swikly.com", "api.sandbox.swikly.com"],
    );
    mock.restoreAll();
    fakeApi({ "GET /v1/accounts": accounts });
    assert.equal((await swikly.checkAccount(credentials, "GBP")).pending, "no_payment_method");
    await assert.rejects(
      swikly.checkAccount({ ...credentials, accountId: DEPOSIT }, "EUR"),
      /does not open the account/,
    );
  });
});

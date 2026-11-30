import assert from "node:assert/strict";
import { beforeEach, describe, mock, test } from "node:test";

// The store's Stripe account and balance a refund is held to, without Stripe: what is
// available in the payment's currency, read on the connected account, and who covers a
// negative balance, read from the account. The account failing fails the whole read
// (nobody can tell whether the balance matters); the balance failing leaves it null, for
// the refund to judge by the account (packages/api services/stripe-refunds.test.ts).

type Answer = () => Promise<unknown>;
const calls: Array<{ what: "balance" | "account"; args: unknown[] }> = [];
const answers: { balance: Answer; account: Answer } = {
  balance: async () => ({ available: [] }),
  account: async () => ({ type: "standard" }),
};

mock.module("@/lib/stripe/client", {
  namedExports: {
    stripe: {
      balance: {
        retrieve: (...args: unknown[]) => {
          calls.push({ what: "balance", args });
          return answers.balance();
        },
      },
      accounts: {
        retrieve: (...args: unknown[]) => {
          calls.push({ what: "account", args });
          return answers.account();
        },
      },
    },
  },
});

// Loaded once Stripe's client is mocked.
const load = () => import("./stripe-refund-stripe");

const entry = (amount: number, currency: string) => ({ amount, currency, source_types: {} });

beforeEach(() => {
  calls.length = 0;
  answers.balance = async () => ({ available: [] });
  answers.account = async () => ({ type: "standard" });
});

describe("availableMinorIn", () => {
  test("what the balance holds in the currency, in its minor units, whatever the case", async () => {
    const { availableMinorIn } = await load();
    const available = [entry(12_345, "eur"), entry(700, "usd")];
    assert.equal(availableMinorIn(available, "EUR"), 12_345);
    assert.equal(availableMinorIn(available, "usd"), 700);
  });

  test("none in that currency is zero; a balance owed to Stripe is negative", async () => {
    const { availableMinorIn } = await load();
    assert.equal(availableMinorIn([entry(5_000, "usd")], "EUR"), 0);
    assert.equal(availableMinorIn([], "EUR"), 0);
    assert.equal(availableMinorIn([entry(0, "eur")], "EUR"), 0);
    assert.equal(availableMinorIn([entry(-2_000, "eur")], "EUR"), -2_000);
  });

  test("every entry in the currency counts", async () => {
    const { availableMinorIn } = await load();
    assert.equal(availableMinorIn([entry(1_000, "eur"), entry(-250, "eur")], "EUR"), 750);
  });

  test("a currency without decimals counts whole units", async () => {
    const { availableMinorIn } = await load();
    assert.equal(availableMinorIn([entry(4_500, "jpy")], "JPY"), 4_500);
  });
});

describe("platformAdvancesNegativeBalance", () => {
  test("Express and Custom accounts: the platform covers a negative balance first", async () => {
    const { platformAdvancesNegativeBalance } = await load();
    assert.equal(platformAdvancesNegativeBalance({ type: "express" }), true);
    assert.equal(platformAdvancesNegativeBalance({ type: "custom" }), true);
  });

  test("an account whose losses the platform carries, whatever its type", async () => {
    const { platformAdvancesNegativeBalance } = await load();
    assert.equal(
      platformAdvancesNegativeBalance({
        type: "none",
        controller: { losses: { payments: "application" } },
      }),
      true,
    );
    assert.equal(
      platformAdvancesNegativeBalance({
        type: "standard",
        controller: { losses: { payments: "application" } },
      }),
      true,
    );
  });

  test("Standard accounts, and losses Stripe carries: Stripe recovers it from the store", async () => {
    const { platformAdvancesNegativeBalance } = await load();
    assert.equal(platformAdvancesNegativeBalance({ type: "standard" }), false);
    assert.equal(
      platformAdvancesNegativeBalance({
        type: "standard",
        controller: { losses: { payments: "stripe" } },
      }),
      false,
    );
    assert.equal(
      platformAdvancesNegativeBalance({
        type: "none",
        controller: { losses: { payments: "stripe" } },
      }),
      false,
    );
    assert.equal(platformAdvancesNegativeBalance({ type: "none", controller: {} }), false);
  });
});

describe("readBalance", () => {
  test("reads the balance on the connected account and the account from the platform, at once, briefly", async () => {
    const { REFUND_BALANCE_TIMEOUT_MS, stripeRefunds } = await load();
    answers.balance = async () => ({ available: [entry(3_000, "eur")] });
    const read = await stripeRefunds.readBalance("acct_store", "EUR");
    assert.deepEqual(read, { availableMinor: 3_000, platformAdvancesNegativeBalance: false });
    const options = { timeout: REFUND_BALANCE_TIMEOUT_MS, maxNetworkRetries: 0 };
    assert.deepEqual(
      calls.map(({ what, args }) => [what, args]),
      [
        ["balance", [{}, { stripeAccount: "acct_store", ...options }]],
        ["account", ["acct_store", {}, options]],
      ],
    );
    assert.ok(REFUND_BALANCE_TIMEOUT_MS <= 5_000, "a short wait: the dialog waits for it");
  });

  test("zero, negative, or absent in the payment's currency", async () => {
    const { stripeRefunds } = await load();
    for (const [available, expected] of [
      [[entry(0, "eur")], 0],
      [[entry(-2_000, "eur")], -2_000],
      [[entry(9_900, "usd")], 0],
    ] as const) {
      answers.balance = async () => ({ available });
      assert.equal((await stripeRefunds.readBalance("acct_store", "EUR")).availableMinor, expected);
    }
  });

  test("who covers a negative balance comes from the account", async () => {
    const { stripeRefunds } = await load();
    for (const [account, expected] of [
      [{ type: "standard" }, false],
      [{ type: "express" }, true],
      [{ type: "custom" }, true],
      [{ type: "none", controller: { losses: { payments: "application" } } }, true],
    ] as const) {
      answers.account = async () => account;
      assert.equal(
        (await stripeRefunds.readBalance("acct_store", "EUR")).platformAdvancesNegativeBalance,
        expected,
      );
    }
  });

  test("the balance failing leaves it unknown, with the account read", async () => {
    const { stripeRefunds } = await load();
    answers.balance = async () => {
      throw new Error("Request aborted due to timeout");
    };
    for (const [account, expected] of [
      [{ type: "standard" }, false],
      [{ type: "express" }, true],
    ] as const) {
      answers.account = async () => account;
      assert.deepEqual(await stripeRefunds.readBalance("acct_store", "EUR"), {
        availableMinor: null,
        platformAdvancesNegativeBalance: expected,
      });
    }
  });

  test("the account failing fails the read, whatever the balance", async () => {
    const { stripeRefunds } = await load();
    answers.account = async () => {
      throw new Error("The provided key does not have access to account");
    };
    answers.balance = async () => ({ available: [entry(3_000, "eur")] });
    await assert.rejects(stripeRefunds.readBalance("acct_store", "EUR"), /does not have access/);
    answers.balance = async () => {
      throw new Error("Request aborted due to timeout");
    };
    await assert.rejects(stripeRefunds.readBalance("acct_store", "EUR"), /does not have access/);
  });
});

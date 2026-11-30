import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

// What refuses a refund for the store's Stripe balance, whoever asks (dashboard, API key,
// agent): never a Standard account, whose negative balance Stripe recovers from the
// store; on an account whose negative balance the platform would advance, an amount past
// what the balance covers once the account's refunds in flight are taken off, and any
// amount while Stripe does not tell it; and any account while Stripe does not tell which
// it is. Where it runs (alone on the account, under the reservation's lock, before
// anything is asked or an approval consumed): apps/web/lib/api/stripe-refunds-procedure.db.test.ts.

// @louez/utils is a CommonJS workspace package: its named exports are not
// statically visible to the ESM loader, so hand them over through require.
const require = createRequire(import.meta.url);
const utils: Record<string, unknown> = require("@louez/utils");
mock.module("@louez/utils", { namedExports: utils });

const { balanceRefusal, coverableBalance } = await import("./stripe-refunds");

/** The refusal's code, retryable flag and facts, as the API answers them; null for none. */
const refusalOf = (error: Error | null) => {
  if (error === null) return null;
  const { code, retryable, details } = (
    error as Error & {
      data: { code: string; retryable: boolean; details?: unknown };
    }
  ).data;
  return { code, retryable, details, message: error.message };
};

const standard = (availableMinor: number | null) => ({
  availableMinor,
  platformAdvancesNegativeBalance: false,
});
const covered = (availableMinor: number | null) => ({
  availableMinor,
  platformAdvancesNegativeBalance: true,
});

describe("balanceRefusal", () => {
  test("a Standard account is never refused for its balance: past it, negative, or not told", () => {
    for (const balance of [
      standard(50_000),
      standard(3_000),
      standard(0),
      standard(-2_000),
      standard(null),
    ]) {
      assert.equal(balanceRefusal(balance, 12_000, "EUR"), null, JSON.stringify(balance));
    }
  });

  test("an account the platform covers, within its balance or exactly it, is refunded", () => {
    assert.equal(balanceRefusal(covered(50_000), 12_000, "EUR"), null);
    assert.equal(balanceRefusal(covered(12_000), 12_000, "EUR"), null);
  });

  test("past its balance: refused, not retryable, with the balance, the amount and the currency", () => {
    const refusal = refusalOf(balanceRefusal(covered(3_000), 12_000, "EUR"));
    assert.ok(refusal);
    assert.equal(refusal.code, "REFUND_EXCEEDS_AVAILABLE_BALANCE");
    assert.equal(refusal.retryable, false);
    assert.deepEqual(refusal.details, { available: "30.00", requested: "120.00", currency: "EUR" });
    assert.match(refusal.message, /nothing was refunded/);
  });

  test("an empty or negative balance refuses any amount, and says what it holds", () => {
    assert.deepEqual(refusalOf(balanceRefusal(covered(0), 1, "EUR"))?.details, {
      available: "0.00",
      requested: "0.01",
      currency: "EUR",
    });
    assert.deepEqual(refusalOf(balanceRefusal(covered(-2_050), 10_000, "EUR"))?.details, {
      available: "-20.50",
      requested: "100.00",
      currency: "EUR",
    });
  });

  test("in a currency without decimals, in its whole units", () => {
    assert.equal(balanceRefusal(covered(4_500), 4_500, "JPY"), null);
    assert.deepEqual(refusalOf(balanceRefusal(covered(4_500), 5_000, "JPY"))?.details, {
      available: "4500",
      requested: "5000",
      currency: "JPY",
    });
  });

  test("its balance not told, or the account not told: refused, retryable, nothing refunded", () => {
    for (const balance of [covered(null), null]) {
      const refusal = refusalOf(balanceRefusal(balance, 100, "EUR"));
      assert.equal(refusal?.code, "REFUND_BALANCE_UNAVAILABLE");
      assert.equal(refusal?.retryable, true);
      assert.match(refusal?.message ?? "", /nothing was refunded/);
    }
  });
});

describe("coverableBalance", () => {
  const ACCOUNT = { accountId: "acct_store", currency: "EUR" };
  /** A port whose account holds `inFlightMinor` in flight, with each account it was asked about. */
  const portHolding = (inFlightMinor: number) => {
    const asked: unknown[] = [];
    return {
      asked,
      port: {
        accountInFlight: async (_executor: unknown, account: unknown) => {
          asked.push(account);
          return inFlightMinor;
        },
      },
    };
  };
  // No query runs in these tests: the executor is never touched.
  const executor = {} as Parameters<typeof coverableBalance>[1];

  test("an account the platform covers: what Stripe states, less the account's refunds in flight", async () => {
    const { port, asked } = portHolding(8_000);
    assert.deepEqual(await coverableBalance(port, executor, covered(10_000), ACCOUNT), {
      availableMinor: 2_000,
      platformAdvancesNegativeBalance: true,
    });
    assert.deepEqual(asked, [ACCOUNT]);
  });

  test("80.00 then 80.00 on 100.00: the second, counted after the first, is refused for the 20.00 left", async () => {
    const { port } = portHolding(8_000);
    const left = await coverableBalance(port, executor, covered(10_000), ACCOUNT);
    assert.deepEqual(refusalOf(balanceRefusal(left, 8_000, "EUR"))?.details, {
      available: "20.00",
      requested: "80.00",
      currency: "EUR",
    });
    assert.equal(balanceRefusal(left, 2_000, "EUR"), null);
  });

  test("nothing in flight: as Stripe states it", async () => {
    const { port } = portHolding(0);
    assert.deepEqual(
      await coverableBalance(port, executor, covered(2_000), ACCOUNT),
      covered(2_000),
    );
  });

  test("a Standard account, a balance not told, or no account told: as Stripe states it, nothing read", async () => {
    const { port, asked } = portHolding(8_000);
    for (const balance of [standard(10_000), covered(null), null]) {
      assert.deepEqual(await coverableBalance(port, executor, balance, ACCOUNT), balance);
    }
    assert.deepEqual(asked, []);
  });
});

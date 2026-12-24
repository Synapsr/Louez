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

// @louez/types and @louez/utils are CommonJS workspace packages: their named
// exports are not statically visible to the ESM loader, so hand them over
// through require.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

const { balanceRefusal, coverableBalance, readCoverableBalance } = await import("./stripe-refunds");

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

  test("withheld from a caller who may not see the account whole: refused the same, its balance untold", () => {
    assert.equal(balanceRefusal(covered(50_000), 12_000, "EUR", true), null);
    const refusal = refusalOf(balanceRefusal(covered(3_000), 12_000, "EUR", true));
    assert.ok(refusal);
    assert.equal(refusal.code, "REFUND_EXCEEDS_AVAILABLE_BALANCE");
    assert.deepEqual(refusal.details, { available: null, requested: "120.00", currency: "EUR" });
    assert.doesNotMatch(refusal.message, /30[.,]00/);
    assert.match(refusal.message, /nothing was refunded/);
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
  test("an account the platform covers: what Stripe states, less the account's refunds in flight", () => {
    assert.deepEqual(coverableBalance(covered(10_000), 8_000), {
      availableMinor: 2_000,
      platformAdvancesNegativeBalance: true,
    });
    assert.deepEqual(coverableBalance(covered(2_000), 0), covered(2_000));
  });

  test("80.00 then 80.00 on 100.00: the second, counted after the first, is refused for the 20.00 left", () => {
    const left = coverableBalance(covered(10_000), 8_000);
    assert.deepEqual(refusalOf(balanceRefusal(left, 8_000, "EUR"))?.details, {
      available: "20.00",
      requested: "80.00",
      currency: "EUR",
    });
    assert.equal(balanceRefusal(left, 2_000, "EUR"), null);
  });

  test("a Standard account, a balance not told, or no account told: as Stripe states it", () => {
    for (const balance of [standard(10_000), covered(null), null]) {
      assert.deepEqual(coverableBalance(balance, 8_000), balance);
    }
  });
});

describe("readCoverableBalance", () => {
  const ACCOUNT = { accountId: "acct_store", currency: "EUR" };
  // No query runs in these tests: the executor is handed to the port, untouched.
  const executor = {} as Parameters<typeof readCoverableBalance>[1];
  /**
   * A port whose account holds `inFlightMinor` in flight and `told` at Stripe, as each is
   * read, with the reads in the order made.
   */
  const portTelling = (
    inFlightMinor: () => number,
    told: () => Promise<ReturnType<typeof covered> | ReturnType<typeof standard>>,
  ) => {
    const reads: string[] = [];
    return {
      reads,
      port: {
        accountInFlight: async (given: unknown, account: unknown) => {
          assert.equal(given, executor);
          assert.deepEqual(account, ACCOUNT);
          reads.push("in flight");
          return inFlightMinor();
        },
        readBalance: async (account: { accountId: string; currency: string }) => {
          assert.deepEqual(account, ACCOUNT);
          reads.push("stripe");
          return told();
        },
      },
    };
  };

  test("the refunds in flight are read before Stripe's figure, on the executor given", async () => {
    const { port, reads } = portTelling(
      () => 8_000,
      async () => covered(10_000),
    );
    assert.deepEqual(await readCoverableBalance(port, executor, ACCOUNT), covered(2_000));
    assert.deepEqual(reads, ["in flight", "stripe"]);
  });

  test("a refund Stripe makes while its balance is read stays counted: 80.00 more cannot pass on 100.00", async () => {
    // The refund of 80.00 is in flight when read, then Stripe makes it and Louez records
    // it while the balance is read, which still states the 100.00 of before.
    let inFlight = 8_000;
    const { port } = portTelling(
      () => inFlight,
      async () => {
        inFlight = 0;
        return covered(10_000);
      },
    );
    const held = await readCoverableBalance(port, executor, ACCOUNT);
    assert.equal(
      refusalOf(balanceRefusal(held, 8_000, "EUR"))?.code,
      "REFUND_EXCEEDS_AVAILABLE_BALANCE",
    );
  });

  test("Stripe not telling the account: null; a Standard account: as Stripe states it", async () => {
    const failing = portTelling(
      () => 8_000,
      async () => {
        throw new Error("Request aborted due to timeout");
      },
    );
    assert.equal(await readCoverableBalance(failing.port, executor, ACCOUNT), null);
    const told = portTelling(
      () => 8_000,
      async () => standard(3_000),
    );
    assert.deepEqual(await readCoverableBalance(told.port, executor, ACCOUNT), standard(3_000));
  });
});

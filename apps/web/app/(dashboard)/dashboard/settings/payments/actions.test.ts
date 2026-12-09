import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { hasPermission } from "@louez/utils";

// The start of a store's move to its own Stripe account, as the payment settings, the
// home's banner and a blocked refund ask it: only for the store the page showed, still
// the one the dashboard has open, by a member who manages its settings. Every other
// module is replaced: nothing reaches Stripe or the database.

type Store = { id: string; role: "owner" | "member"; stripeAccountId: string | null };
let current: Store | null = null;
const started: Array<{ storeId: string; urls: { returnUrl: string; refreshUrl: string } }> = [];
const counted: unknown[] = [];

mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
mock.module("next/server", { namedExports: { after: (run: () => unknown) => run() } });
mock.module("@/env", {
  namedExports: { env: { NEXT_PUBLIC_APP_URL: "https://app.louez.test", STRIPE_SECRET_KEY: "" } },
});
mock.module("@/lib/demo/refuse-on-demo-store", {
  namedExports: { refuseOnDemoStore: async () => null },
});
mock.module("@/lib/store-context", {
  namedExports: { getCurrentStore: async () => current, hasPermission },
});
mock.module("@/lib/auth", { namedExports: { auth: async () => ({ user: { id: "user_1" } }) } });
mock.module("@/lib/api/ports", { namedExports: { apiPorts: { urls: {} } } });
mock.module("@/lib/stripe/account-migration", {
  namedExports: { getStripeAccountAccess: async () => "full" },
});
mock.module("@/lib/stripe/client", { namedExports: { stripeKeyMode: () => "test" } });
mock.module("@/lib/product-analytics/stripe-account-migration", {
  namedExports: {
    captureStripeAccountMigrationEvent: async (event: unknown) => {
      counted.push(event);
    },
  },
});
mock.module("@louez/api/adapters/stripe-connect", {
  namedExports: {
    createAccountDashboardUrl: async () => null,
    createDashboardUrl: async () => null,
  },
});
mock.module("@louez/api/services/stripe-connect", {
  namedExports: {
    cancelConnectAccountMigration: async () => "gone",
    dismissStripeMigrationBanner: async () => {},
    getStoreStripeMigrationState: async () => ({
      active: null,
      onboarding: null,
      legacyAccounts: [],
    }),
    requireConnectClient: () => ({}),
    startConnectOnboarding: async () => ({ url: "" }),
    writeConnectColumns: async () => [],
    startConnectAccountMigration: async (input: {
      store: Store;
      returnUrls: (accountId: string) => { returnUrl: string; refreshUrl: string };
    }) => {
      started.push({ storeId: input.store.id, urls: input.returnUrls("acct_1New") });
      return {
        url: "https://connect.stripe.test/onboarding/acct_1New",
        accountId: "acct_1New",
        resumed: false,
      };
    },
  },
});

// Loaded once every module it reaches is replaced.
const start = async (
  input: Parameters<typeof import("./actions").startStripeAccountMigration>[0],
) => (await import("./actions")).startStripeAccountMigration(input);

const STORE_A: Store = { id: "store_a_000000000001", role: "owner", stripeAccountId: "acct_1Old" };
const STORE_B: Store = { id: "store_b_000000000001", role: "owner", stripeAccountId: "acct_1OldB" };

beforeEach(() => {
  started.length = 0;
  counted.length = 0;
  current = null;
});

test("the store the page showed, still open: Stripe's onboarding for it, coming back to it", async () => {
  current = STORE_A;
  const answer = await start({ storeId: STORE_A.id, surface: "settings" });
  assert.deepEqual(answer, { url: "https://connect.stripe.test/onboarding/acct_1New" });
  assert.equal(started.length, 1);
  assert.equal(started[0]?.storeId, STORE_A.id);
  assert.match(
    started[0]?.urls.returnUrl ?? "",
    new RegExp(`account=acct_1New&store=${STORE_A.id}$`),
  );
  assert.equal(counted.length, 1);
});

test("another store opened in another tab since: refused, nothing asked of Stripe", async () => {
  current = STORE_B;
  for (const surface of ["settings", "dashboard_banner", "refund_block"] as const) {
    assert.deepEqual(await start({ storeId: STORE_A.id, surface }), {
      error: "errors.activeStoreChanged",
    });
  }
  assert.deepEqual(started, []);
  assert.deepEqual(counted, []);
});

test("a member who does not manage the open store's settings: refused, nothing asked of Stripe", async () => {
  current = { ...STORE_A, role: "member" };
  assert.deepEqual(await start({ storeId: STORE_A.id, surface: "settings" }), {
    error: "errors.permissionDenied",
  });
  current = null;
  assert.deepEqual(await start({ storeId: STORE_A.id, surface: "settings" }), {
    error: "errors.unauthorized",
  });
  assert.deepEqual(started, []);
});

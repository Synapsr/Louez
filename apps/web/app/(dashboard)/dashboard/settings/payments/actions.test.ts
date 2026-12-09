import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { platformErrors } from "@louez/api/platform/errors";
import { hasPermission } from "@louez/utils";

// The payment settings' actions that reach a whole Stripe account or the store's move to
// its own: the start of the move and the close of the home's banner, only for the store
// the page showed, still the one the dashboard has open, by a member who manages its
// settings; the Stripe dashboard of the store's account, only for a member who may see
// the account whole. Every other module is replaced: nothing reaches Stripe or the
// database.

type Store = { id: string; role: "owner" | "member"; stripeAccountId: string | null };
let current: Store | null = null;
const started: Array<{ storeId: string; urls: { returnUrl: string; refreshUrl: string } }> = [];
const counted: unknown[] = [];
let access: "full" | "shared" = "full";
const VIEWER = { userId: "user_1", platformAdmin: false };
const onboarded: unknown[] = [];
const dashboardsMade: string[] = [];
const dismissed: string[] = [];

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
  namedExports: {
    getStripeAccountAccess: async () => access,
    signedInConnectViewer: async () => VIEWER,
  },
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
    createDashboardUrl: async (_client: unknown, accountId: string) => {
      dashboardsMade.push(accountId);
      return "https://connect.stripe.test/express/login";
    },
  },
});
mock.module("@louez/api/services/stripe-connect", {
  namedExports: {
    cancelConnectAccountMigration: async () => "gone",
    dismissStripeMigrationBanner: async ({ storeId }: { storeId: string }) => {
      dismissed.push(storeId);
    },
    getStoreStripeMigrationState: async () => ({
      active: null,
      onboarding: null,
      legacyAccounts: [],
    }),
    requireConnectClient: () => ({}),
    startConnectOnboarding: async (input: { store: Store; viewer: unknown }) => {
      onboarded.push(input.viewer);
      // The service's rule (packages/api `accountToOnboard`): a shared account, refused.
      if (access !== "full") throw platformErrors.permissionDenied("manage_settings");
      return { url: `https://connect.stripe.test/setup/${input.store.stripeAccountId}` };
    },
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
const actions = () => import("./actions");
const start = async (
  input: Parameters<typeof import("./actions").startStripeAccountMigration>[0],
) => (await actions()).startStripeAccountMigration(input);

const STORE_A: Store = { id: "store_a_000000000001", role: "owner", stripeAccountId: "acct_1Old" };
const STORE_B: Store = { id: "store_b_000000000001", role: "owner", stripeAccountId: "acct_1OldB" };

beforeEach(() => {
  started.length = 0;
  counted.length = 0;
  dashboardsMade.length = 0;
  dismissed.length = 0;
  onboarded.length = 0;
  access = "full";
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

test("the home's banner is closed for the store the page showed only", async () => {
  const { dismissStripeMigrationBanner } = await actions();
  current = STORE_B;
  assert.deepEqual(await dismissStripeMigrationBanner(STORE_A.id), {
    error: "errors.activeStoreChanged",
  });
  assert.deepEqual(dismissed, []);
  assert.deepEqual(await dismissStripeMigrationBanner(STORE_B.id), { success: true });
  assert.deepEqual(dismissed, [STORE_B.id]);
});

test("the store's Stripe dashboard: only for a member who may see its account whole", async () => {
  const { getStripeDashboardUrl } = await actions();
  // The store still takes its payments on an account another store left, which the
  // member does not manage: its dashboard shows that store's history too.
  current = STORE_B;
  access = "shared";
  assert.deepEqual(await getStripeDashboardUrl(), { error: "errors.permissionDenied" });
  assert.deepEqual(dashboardsMade, [], "no login link made");
  access = "full";
  assert.deepEqual(await getStripeDashboardUrl(), {
    url: "https://connect.stripe.test/express/login",
  });
  assert.deepEqual(dashboardsMade, [STORE_B.stripeAccountId]);
});

test("the store's onboarding goes to Stripe for the signed-in person, refused for an account shared beyond their stores", async () => {
  const { startStripeOnboarding } = await actions();
  current = { ...STORE_B, stripeAccountId: "acct_1Pending" };
  access = "shared";
  assert.deepEqual(await startStripeOnboarding(), { error: "errors.permissionDenied" });
  assert.deepEqual(onboarded, [VIEWER], "the service judged it for the signed-in person");
  access = "full";
  assert.deepEqual(await startStripeOnboarding(), {
    url: "https://connect.stripe.test/setup/acct_1Pending",
  });
});

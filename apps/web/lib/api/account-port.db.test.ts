import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createMemoryStorage } from "@louez/api/platform/memory-storage";
import { createTestNewStores } from "@louez/api/platform/test-new-stores";
import { createTestUrls } from "@louez/api/platform/test-urls";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { WHATS_NEW_ANNOUNCEMENTS } from "@/lib/whats-new.constants";

// What the signed-in user changes on their own account, through the dashboard's
// account procedures and the app's own port, on a database: the onboarding's
// answers before any store, the shortcuts, the announcements read, and the
// active store, which only a member of it may pick.

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  mock.module(name, { namedExports: require(name) });
}

const USER = "acp_user_00000000001";
const OTHER_USER = "acp_user_00000000002";
const STORE = "acp_store_a_000000001";
const OTHER_STORE = "acp_store_b_000000001";

const SESSION_HEADER = "x-test-session-user";
mock.module("@louez/auth", {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@acp.test` } } : null;
        },
      },
    },
  },
});
mock.module("@/lib/auth", {
  namedExports: { auth: async () => ({ user: { id: USER, email: `${USER}@acp.test` } }) },
});

/** The request's cookies, and the ones its answer sets. */
const requestCookies = new Map<string, string>();
const answerCookies = new Map<string, string>();
mock.module("next/headers", {
  namedExports: {
    headers: async () => new Headers(),
    cookies: async () => ({
      get: (name: string) => {
        const value = requestCookies.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: (name: string, value: string) => answerCookies.set(name, value),
    }),
  },
});
mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });
mock.module("@/lib/storage/files", { namedExports: { getImageFiles: () => ({}) } });
const captured: Array<{ event: string; distinctId: string }> = [];
mock.module("@/lib/product-analytics/analytics", {
  namedExports: {
    captureProductServerEvent: async (event: { event: string; distinctId: string }) => {
      captured.push(event);
    },
  },
});

describe(
  "the account procedures and the app's port (database)",
  {
    skip: skipWithoutTestDatabase(),
  },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let orm: typeof import("drizzle-orm");
    let accountPort: typeof import("./account-port").accountPort;
    let appRouter: typeof import("@louez/api/router").appRouter;
    let createRouterClient: typeof import("@orpc/server").createRouterClient;

    const account = () =>
      createRouterClient(appRouter.dashboard.account, {
        context: {
          headers: new Headers({ [SESSION_HEADER]: USER }),
          transport: "rpc" as const,
          ports: {
            planFeatures: async () => ({ apiAccess: true }),
            runReservationEffects: async () => {},
            insurance: { createContract: async () => null, cancelContract: async () => {} },
            newStores: createTestNewStores(),
            dispatchEffects: () => {},
            storage: createMemoryStorage(),
            urls: createTestUrls(),
            afterCommit: () => {},
            account: accountPort,
          },
        },
      });

    const userRow = async (id = USER) => {
      const row = await louezDb.db.query.users.findFirst({ where: orm.eq(louezDb.users.id, id) });
      assert.ok(row);
      return row;
    };

    async function refused(promise: Promise<unknown>, code: string) {
      await assert.rejects(promise, (error: { data?: { code?: string } }) => {
        assert.equal(error.data?.code, code, String(error));
        return true;
      });
    }

    before(async () => {
      database = await createTestDatabase("account_port");
      louezDb = await import("@louez/db");
      orm = await import("drizzle-orm");
      ({ accountPort } = await import("./account-port"));
      ({ appRouter } = await import("@louez/api/router"));
      ({ createRouterClient } = await import("@orpc/server"));
      await louezDb.db.insert(louezDb.stores).values([
        { id: STORE, userId: USER, name: "Mine", slug: "acp-mine" },
        { id: OTHER_STORE, userId: OTHER_USER, name: "Theirs", slug: "acp-theirs" },
      ]);
      await louezDb.db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: USER, role: "member" },
        { storeId: OTHER_STORE, userId: OTHER_USER, role: "owner" },
      ]);
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(async () => {
      requestCookies.clear();
      answerCookies.clear();
      captured.length = 0;
      await louezDb.db.delete(louezDb.users);
      await louezDb.db.insert(louezDb.users).values([
        { id: USER, email: "me@acp.test", name: "Me" },
        { id: OTHER_USER, email: "other@acp.test", name: "Other" },
      ]);
    });

    test("the profile step saves on the caller's account, with where the sign-up came from", async () => {
      requestCookies.set("louez_signup_origin", "reeent");
      await account().updateProfile({
        name: " Ada ",
        businessType: "individual",
        productCategory: null,
        fleetSize: null,
      });
      const user = await userRow();
      assert.equal(user.name, "Ada");
      assert.equal(user.businessType, "individual");
      assert.ok(user.profileCompletedAt);
      assert.equal((await userRow(OTHER_USER)).name, "Other");
      assert.deepEqual(
        captured.map(({ event, distinctId }) => [event, distinctId]),
        [["onboarding_profile_completed", USER]],
      );
    });

    test("the first acquisition answer stays", async () => {
      await account().saveAcquisitionChannel({ channel: "other", other: "  A friend " });
      await account().saveAcquisitionChannel({ channel: "skipped", other: "" });
      const user = await userRow();
      assert.equal(user.acquisitionChannel, "other");
      assert.equal(user.acquisitionChannelOther, "A friend");
      assert.equal(captured.length, 1);
    });

    test("the reeent answer fills the status only when it says « particulier » and none was given", async () => {
      await account().acknowledgeReeentIntro({ status: "professional" });
      const first = await userRow();
      assert.ok(first.reeentIntroAcknowledgedAt);
      assert.equal(first.businessType, null);
      await account().acknowledgeReeentIntro({ status: "individual" });
      const second = await userRow();
      assert.equal(second.businessType, "individual");
      assert.deepEqual(second.reeentIntroAcknowledgedAt, first.reeentIntroAcknowledgedAt);
    });

    test("shortcuts are saved, cleared, and refused when unknown or used twice", async () => {
      await account().updateKeyboardShortcuts({ overrides: { save: "Mod+Shift+S" } });
      assert.deepEqual((await userRow()).keyboardShortcuts, { save: "Mod+Shift+S" });
      const invalid: Array<Record<string, string | string[]>> = [
        { save: "Mod+K" },
        { unknown: "Mod+U" },
        { save: ["G", "S"] },
      ];
      for (const overrides of invalid) {
        await refused(
          account().updateKeyboardShortcuts({ overrides }),
          "KEYBOARD_SHORTCUTS_INVALID",
        );
      }
      assert.deepEqual((await userRow()).keyboardShortcuts, { save: "Mod+Shift+S" });
      await account().updateKeyboardShortcuts({ overrides: {} });
      assert.equal((await userRow()).keyboardShortcuts, null);
    });

    test("announcements read add up, and an unknown one is dropped", async () => {
      const [first, second] = WHATS_NEW_ANNOUNCEMENTS;
      await account().markWhatsNewSeen({ announcementIds: [first.id, "unknown"] });
      await account().markWhatsNewSeen({ announcementIds: [second.id] });
      assert.deepEqual((await userRow()).whatsNewProgress, {
        dismissedFeatureIds: [],
        seenIds: [first.id, second.id],
      });
      await account().dismissWhatsNewFeature({ featureId: "unknown" });
      assert.deepEqual((await userRow()).whatsNewProgress?.dismissedFeatureIds, []);
    });

    test("a store of the user's becomes the active one, another's never, and none on a standalone instance", async () => {
      await refused(account().switchStore({ storeId: STORE }), "NO_STORE_ACCESS");
      process.env.LOUEZ_MODE = "platform";
      await refused(account().switchStore({ storeId: OTHER_STORE }), "NO_STORE_ACCESS");
      await refused(account().switchStore({ storeId: "no-such-store" }), "NO_STORE_ACCESS");
      assert.equal(answerCookies.size, 0);
      await account().switchStore({ storeId: STORE });
      assert.equal(answerCookies.get("louez_active_store"), STORE);
    });
  },
);

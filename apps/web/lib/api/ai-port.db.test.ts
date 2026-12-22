import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createMemoryStorage } from "@louez/api/platform/memory-storage";
import { createTestNewStores } from "@louez/api/platform/test-new-stores";
import { createTestUrls } from "@louez/api/platform/test-urls";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { AiPhoneSettings } from "@louez/types";

import { closeNetworkForSuite } from "@/lib/testing/network-guard";

// The dashboard's AI procedures with the app's own port, on a database: who may
// save the settings, the voice agent's single number (rented, linked, released)
// and the credits. Only the telephony provider and Stripe are fakes. A number
// rented for the agent is paid in credits every month: the Louez app never
// rents one, linking a number the store owns stays open.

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

process.env.NEXT_PUBLIC_APP_URL = "https://app.louez.test";
const SESSION_HEADER = "x-test-session-user";
mock.module("@louez/auth", {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@aip.test` } } : null;
        },
      },
    },
  },
});
const revalidated: string[] = [];
mock.module("next/cache", {
  namedExports: { revalidatePath: (path: string) => revalidated.push(path) },
});
const features = { aiAdvisor: true, aiPhone: true };
mock.module("@/lib/plan-limits", { namedExports: { getStorePlan: async () => ({ features }) } });
mock.module("@/lib/ai/phone/eligibility", { namedExports: { isVoiceAgentConfigured: () => true } });

/** The telephony provider: what it sold and took back. */
const provider = {
  sold: [] as string[],
  returned: [] as string[],
  searched: [] as unknown[],
  failure: null as Error | null,
};
mock.module("@/lib/voice/client", {
  namedExports: {
    getVoiceProvider: () => ({
      searchAvailableNumbers: async (input: unknown) => {
        if (provider.failure) throw provider.failure;
        provider.searched.push(input);
        return [{ phoneNumber: FRENCH, friendlyName: FRENCH, locality: "Brest", region: null }];
      },
      provisionNumber: async ({ phoneNumber }: { phoneNumber: string }) => {
        if (provider.failure) throw provider.failure;
        provider.sold.push(phoneNumber);
        return { e164: phoneNumber, providerNumberId: `PN${provider.sold.length}` };
      },
      releaseNumber: async (providerNumberId: string) => {
        if (provider.failure) throw provider.failure;
        provider.returned.push(providerNumberId);
      },
    }),
  },
});
const PACKS = [
  { credits: 100, priceCents: 500 },
  { credits: 500, priceCents: 2_000 },
];
mock.module("@/lib/plans", {
  namedExports: { areAiCreditsEnabled: () => true, getAiCreditPackages: () => PACKS },
});
const checkouts: Array<{ storeId: string; successUrl: string }> = [];
let checkoutFailure: Error | null = null;
mock.module("@/lib/stripe/ai-credit-topup", {
  namedExports: {
    createAiCreditTopupCheckoutSession: async (input: { storeId: string; successUrl: string }) => {
      if (checkoutFailure) throw checkoutFailure;
      checkouts.push(input);
      return { sessionId: "cs_1", url: "https://checkout.stripe.test/cs_1" };
    },
  },
});

closeNetworkForSuite();

const FRENCH = "+33298000001";
const OTHER_FRENCH = "+33298000002";
const APP_USER_AGENT = "Mozilla/5.0 (iPhone) Mobile LouezApp/1.0.0 (ios; protocol 1)";
const OWNER = "aip_owner_user_00001";
const MEMBER = "aip_member_user_0001";
const STORE = "aip_store_a_00000001";
const OTHER_STORE = "aip_store_b_00000001";
const DEMO_STORE = "aip_store_demo_00001";

const PHONE = {
  enabled: true,
  language: "fr",
  canTakeReservations: true,
  answerMode: "always",
  recordCalls: false,
} as const;

describe(
  "the AI procedures and the app's port (database)",
  {
    skip: skipWithoutTestDatabase(),
  },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let orm: typeof import("drizzle-orm");
    let aiPort: typeof import("./ai-port").aiPort;
    let appRouter: typeof import("@louez/api/router").appRouter;
    let createRouterClient: typeof import("@orpc/server").createRouterClient;

    const as = (userId = OWNER, storeId = STORE, headers: Record<string, string> = {}) => {
      const context = {
        headers: new Headers({
          [SESSION_HEADER]: userId,
          cookie: `louez_active_store=${storeId}`,
          ...headers,
        }),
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
          ai: aiPort,
        },
      };
      const { ai, aiAdvisor } = appRouter.dashboard;
      return createRouterClient({ ai, aiAdvisor }, { context, path: ["dashboard"] });
    };

    async function refused(promise: Promise<unknown>, code: string, i18nKey?: string) {
      const error = await promise.then(
        () => assert.fail(`expected ${code}, the call succeeded`),
        (cause: { data?: { code?: string; i18nKey?: string } }) => cause,
      );
      assert.equal(error.data?.code, code, String(error));
      if (i18nKey) assert.equal(error.data?.i18nKey, i18nKey);
    }

    const numbers = async () =>
      (
        await louezDb.db
          .select({
            storeId: louezDb.storePhoneNumbers.storeId,
            e164: louezDb.storePhoneNumbers.e164,
            status: louezDb.storePhoneNumbers.status,
            providerNumberId: louezDb.storePhoneNumbers.providerNumberId,
          })
          .from(louezDb.storePhoneNumbers)
          .orderBy(louezDb.storePhoneNumbers.e164)
      ).map((row) => ({ ...row }));

    const storeRow = async (id = STORE) => {
      const [row] = await louezDb.db
        .select({
          phone: louezDb.stores.aiPhoneSettings,
          advisor: louezDb.stores.aiAdvisorSettings,
        })
        .from(louezDb.stores)
        .where(orm.eq(louezDb.stores.id, id));
      return row;
    };

    before(async () => {
      database = await createTestDatabase("ai_port");
      louezDb = await import("@louez/db");
      orm = await import("drizzle-orm");
      ({ aiPort } = await import("./ai-port"));
      ({ appRouter } = await import("@louez/api/router"));
      ({ createRouterClient } = await import("@orpc/server"));

      await louezDb.db.insert(louezDb.users).values([
        { id: OWNER, email: "owner@aip.test" },
        { id: MEMBER, email: "member@aip.test" },
      ]);
      await louezDb.db.insert(louezDb.stores).values([
        { id: STORE, userId: OWNER, name: "Vélos du Port", slug: "aip-velos" },
        { id: OTHER_STORE, userId: OWNER, name: "Kayaks", slug: "aip-kayaks" },
        { id: DEMO_STORE, userId: OWNER, name: "Demo", slug: "aip-demo", demoVertical: "bikes" },
      ]);
      await louezDb.db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: OWNER, role: "owner" },
        { storeId: STORE, userId: MEMBER, role: "member" },
        { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
        { storeId: DEMO_STORE, userId: OWNER, role: "owner" },
      ]);
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(async () => {
      revalidated.length = 0;
      checkouts.length = 0;
      checkoutFailure = null;
      provider.sold.length = 0;
      provider.returned.length = 0;
      provider.searched.length = 0;
      provider.failure = null;
      features.aiAdvisor = true;
      features.aiPhone = true;
      await louezDb.db.delete(louezDb.storePhoneNumbers);
      await louezDb.db
        .update(louezDb.stores)
        .set({ aiPhoneSettings: null, aiAdvisorSettings: null });
    });

    test("the app cannot rent a number: refused before the provider is reached", async () => {
      const app = as(OWNER, STORE, { "user-agent": APP_USER_AGENT });
      await refused(
        app.ai.provisionVoiceNumber({ phoneNumber: FRENCH }),
        "NATIVE_APP_PURCHASE_REFUSED",
      );
      await refused(
        app.ai.createCreditTopupCheckout({ packIndex: 0, locale: "fr" }),
        "NATIVE_APP_PURCHASE_REFUSED",
      );
      assert.deepEqual(provider.sold, []);
      assert.deepEqual(await numbers(), []);
    });

    test("the app still links a number the store owns", async () => {
      const app = as(OWNER, STORE, { "user-agent": APP_USER_AGENT });
      assert.deepEqual(await app.ai.linkVoiceNumber({ phoneNumber: ` ${FRENCH} ` }), {
        e164: FRENCH,
      });
      assert.deepEqual(await numbers(), [
        { storeId: STORE, e164: FRENCH, status: "active", providerNumberId: null },
      ]);
      assert.deepEqual(provider.sold, []);
    });

    test("a demo store reaches neither the provider nor Stripe", async () => {
      const demo = as(OWNER, DEMO_STORE);
      for (const call of [
        () => demo.ai.searchVoiceNumbers({ country: "FR" }),
        () => demo.ai.provisionVoiceNumber({ phoneNumber: FRENCH }),
        () => demo.ai.linkVoiceNumber({ phoneNumber: FRENCH }),
        () => demo.ai.releaseVoiceNumber({}),
        () => demo.ai.updatePhoneSettings(PHONE),
        () => demo.ai.createCreditTopupCheckout({ packIndex: 0, locale: "fr" }),
        () => demo.ai.updateCreditsAutoTopup({ enabled: false, thresholdCredits: 0, packIndex: 0 }),
      ]) {
        await refused(call(), "DEMO_STORE_REFUSED");
      }
      assert.deepEqual(provider.searched, []);
      assert.deepEqual(await numbers(), []);
    });

    test("a store rents one number: two rentals at once buy a single one", async () => {
      const results = await Promise.allSettled([
        as().ai.provisionVoiceNumber({ phoneNumber: FRENCH }),
        as().ai.provisionVoiceNumber({ phoneNumber: OTHER_FRENCH }),
      ]);
      assert.deepEqual(results.map((result) => result.status).sort(), ["fulfilled", "rejected"]);
      assert.equal(provider.sold.length, 1);
      const rows = await numbers();
      assert.equal(rows.length, 1);
      assert.equal(rows[0].status, "active");
      assert.equal(rows[0].providerNumberId, "PN1");

      await refused(
        as().ai.linkVoiceNumber({ phoneNumber: "+33298000003" }),
        "VOICE_NUMBER_ALREADY_BOUND",
        "errors.numberAlreadyBound",
      );
    });

    test("a purchase the provider refuses frees the slot", async () => {
      provider.failure = new Error("no stock");
      await refused(
        as().ai.provisionVoiceNumber({ phoneNumber: FRENCH }),
        "VOICE_NUMBER_PROVISIONING_FAILED",
        "errors.provisioningFailed",
      );
      assert.deepEqual(await numbers(), []);
    });

    test("a number of another store is neither taken nor released from this one", async () => {
      await as(OWNER, OTHER_STORE).ai.linkVoiceNumber({ phoneNumber: FRENCH });
      await refused(as().ai.linkVoiceNumber({ phoneNumber: FRENCH }), "VOICE_NUMBER_IN_USE");
      await refused(as().ai.provisionVoiceNumber({ phoneNumber: FRENCH }), "VOICE_NUMBER_IN_USE");
      await refused(as().ai.releaseVoiceNumber({}), "NO_ACTIVE_VOICE_NUMBER");
      assert.equal((await numbers())[0].storeId, OTHER_STORE);
      assert.deepEqual(provider.sold, []);
    });

    test("an invalid number, country or plan is refused with the page's message", async () => {
      await refused(
        as().ai.linkVoiceNumber({ phoneNumber: "0298" }),
        "VOICE_NUMBER_INVALID",
        "errors.invalidPhoneNumber",
      );
      await refused(
        as().ai.searchVoiceNumbers({ country: "France" }),
        "VOICE_NUMBER_COUNTRY_INVALID",
        "errors.invalidData",
      );
      features.aiPhone = false;
      await refused(
        as().ai.provisionVoiceNumber({ phoneNumber: FRENCH }),
        "AI_FEATURE_NOT_IN_PLAN",
        "errors.featureNotAvailable",
      );
    });

    test("a search filters by area code in the US, by digits elsewhere", async () => {
      await as().ai.searchVoiceNumbers({ country: "us", numberFilter: "415" });
      const { numbers: found } = await as().ai.searchVoiceNumbers({ country: "FR" });
      assert.equal(found[0].phoneNumber, FRENCH);
      assert.deepEqual(provider.searched, [
        { country: "US", areaCode: "415", contains: undefined, limit: 12 },
        { country: "FR", areaCode: undefined, contains: undefined, limit: 12 },
      ]);
    });

    test("releasing the number hands it back and turns the agent off", async () => {
      await as().ai.provisionVoiceNumber({ phoneNumber: FRENCH });
      await as().ai.updatePhoneSettings(PHONE);
      await as().ai.releaseVoiceNumber({});
      assert.deepEqual(provider.returned, ["PN1"]);
      assert.deepEqual(await numbers(), []);
      const phone: AiPhoneSettings | null = (await storeRow()).phone;
      assert.equal(phone?.enabled, false);
    });

    test("turning the agent off releases its number, or says it could not", async () => {
      await as().ai.provisionVoiceNumber({ phoneNumber: FRENCH });
      provider.failure = new Error("provider down");
      assert.deepEqual(await as().ai.updatePhoneSettings({ ...PHONE, enabled: false }), {
        warning: "numberReleaseFailed",
      });
      assert.equal((await numbers()).length, 1);

      provider.failure = null;
      assert.deepEqual(await as().ai.updatePhoneSettings({ ...PHONE, enabled: false }), {
        warning: null,
      });
      assert.deepEqual(await numbers(), []);
      assert.ok(revalidated.includes("/dashboard/ai-assistant/voice"));
    });

    test("a transfer number that is none keeps its own message, and saves nothing", async () => {
      await refused(
        as().ai.updatePhoneSettings({ ...PHONE, transferNumber: "12" }),
        "AI_PHONE_SETTINGS_INVALID",
        "errors.invalidData",
      );
      assert.equal((await storeRow()).phone, null);
    });

    test("only a member who manages settings saves the agents' settings", async () => {
      const advisor = { enabled: true, mode: "optional", storeContext: "Bikes" } as const;
      await refused(as(MEMBER).ai.updatePhoneSettings(PHONE), "PERMISSION_DENIED");
      await refused(as(MEMBER).aiAdvisor.updateSettings(advisor), "PERMISSION_DENIED");
      assert.deepEqual(await storeRow(), { phone: null, advisor: null });

      await as().aiAdvisor.updateSettings({ ...advisor, welcomeMessage: "" });
      assert.deepEqual((await storeRow()).advisor, advisor);
      assert.equal((await storeRow(OTHER_STORE)).advisor, null);
      assert.deepEqual(revalidated, ["/dashboard/ai-assistant/advisor", "/aip-velos"]);
    });

    test("only a member who manages settings buys credits and manages the number", async () => {
      const { ai } = as(MEMBER);
      for (const call of [
        () => ai.createCreditTopupCheckout({ packIndex: 0, locale: "fr" }),
        () => ai.updateCreditsAutoTopup({ enabled: false, thresholdCredits: 0, packIndex: 0 }),
        () => ai.searchVoiceNumbers({ country: "FR" }),
        () => ai.provisionVoiceNumber({ phoneNumber: FRENCH }),
        () => ai.linkVoiceNumber({ phoneNumber: FRENCH }),
        () => ai.releaseVoiceNumber({}),
      ]) {
        await refused(call(), "PERMISSION_DENIED", "errors.permissionDenied");
      }
      assert.deepEqual(checkouts, []);
      assert.deepEqual(provider.searched, []);
      assert.deepEqual(await numbers(), []);
    });

    test("a pack is bought through Stripe, back to a dashboard page only", async () => {
      const bought = await as().ai.createCreditTopupCheckout({
        packIndex: 1,
        locale: "fr",
        returnPath: "https://evil.example/dashboard/",
      });
      assert.equal(bought.url, "https://checkout.stripe.test/cs_1");
      assert.equal(checkouts[0].storeId, STORE);
      assert.equal(
        checkouts[0].successUrl,
        "https://app.louez.test/dashboard/ai-assistant/advisor?topup=success",
      );

      await refused(
        as().ai.createCreditTopupCheckout({ packIndex: 9, locale: "fr" }),
        "AI_CREDIT_PACK_UNKNOWN",
      );
      checkoutFailure = new Error("Stripe is down");
      await refused(
        as().ai.createCreditTopupCheckout({ packIndex: 0, locale: "fr" }),
        "AI_CREDIT_CHECKOUT_FAILED",
      );
    });

    test("the automatic recharge is saved on the store, with its pack", async () => {
      await as().ai.updateCreditsAutoTopup({ enabled: true, thresholdCredits: 20.7, packIndex: 0 });
      const [credits] = await louezDb.db
        .select({
          storeId: louezDb.aiCredits.storeId,
          enabled: louezDb.aiCredits.autoTopupEnabled,
          credits: louezDb.aiCredits.autoTopupCredits,
          priceCents: louezDb.aiCredits.autoTopupPriceCents,
        })
        .from(louezDb.aiCredits);
      assert.deepEqual(
        { ...credits },
        { storeId: STORE, enabled: true, credits: 100, priceCents: 500 },
      );
      assert.ok(revalidated.includes("/dashboard/ai-credits"));
      await refused(
        as().ai.updateCreditsAutoTopup({ enabled: true, thresholdCredits: 20, packIndex: 9 }),
        "AI_CREDIT_PACK_UNKNOWN",
      );
    });
  },
);

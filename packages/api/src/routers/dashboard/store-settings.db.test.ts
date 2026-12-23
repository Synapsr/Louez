import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { eq } from "drizzle-orm";

import {
  createTestDatabase,
  raceOnLockedRow,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "@louez/db/testing";

import type { GooglePlaceSearchFailure } from "../../contracts/review-booster";
import { createMemoryStorage } from "../../platform/memory-storage";
import type { ApiEvent, ApiPorts } from "../../platform/ports";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "store-settings-test-secret";
process.env.NODE_ENV = "test";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// A dashboard session, read from a test header: Better Auth stays out.
const SESSION_HEADER = "x-test-session-user";
mock.module("@louez/auth", {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@sst.test` } } : null;
        },
      },
    },
  },
});

// The settings a signed-in person writes from the dashboard alone: promo codes,
// the store's own notifications, the Review Booster, the marketplace channel,
// what platform staff set, and the development reset of the invoicing setup.

const OWNER = "sst_owner_user_000001";
const MEMBER = "sst_member_user_00001";
const STAFF = "sst_staff_user_000001";
const STORE = "sst_store_a_000000001";
const OTHER_STORE = "sst_store_b_000000001";
const WEBHOOK = "https://discord.com/api/webhooks/123/abc-DEF";
const REVIEWS = {
  enabled: true,
  googlePlaceId: "place-1",
  googlePlaceName: "Brest Surf",
  googlePlaceAddress: "Brest",
  googleRating: 4.8,
  googleReviewCount: 120,
  displayReviewsOnStorefront: true,
  showReviewPromptInPortal: true,
  autoSendThankYouEmail: true,
  autoSendThankYouSms: false,
  emailDelayHours: 24,
  smsDelayHours: 24,
};
const PROMO = {
  code: "summer",
  type: "percentage" as const,
  value: 10,
  minimumAmount: null,
  maxUsageCount: null,
  startsAt: new Date("2031-06-01T00:00:00.000Z"),
  expiresAt: null,
  isActive: true,
};
const BILLING = {
  billingMode: "pay_as_you_go" as const,
  payAsYouGoConfig: { flatRateCents: 100, tiers: [], currency: "eur" },
  freeReservationsGranted: 5,
};

describe(
  "the store settings of the dashboard (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let orpc: typeof import("@orpc/server");
    let routers: ReturnType<typeof pick>;
    const pick = ({ dashboardRouter }: typeof import("./index")) => ({
      marketplace: dashboardRouter.marketplace,
      notifications: dashboardRouter.notifications,
      platformAdmin: dashboardRouter.platformAdmin,
      promoCodes: dashboardRouter.promoCodes,
      reviewBooster: dashboardRouter.reviewBooster,
      settings: dashboardRouter.settings,
    });

    const events: ApiEvent[] = [];
    /** What the app answers, and what it was asked. */
    let discordAnswers = true;
    let automation = true;
    /** Why Google gives no listings, or null when it answers. */
    let searchFailure: GooglePlaceSearchFailure | null = null;
    const asked: unknown[] = [];
    const ports: ApiPorts = {
      planFeatures: async () => ({ apiAccess: true }),
      runReservationEffects: async () => {},
      insurance: { createContract: async () => null, cancelContract: async () => {} },
      newStores: createTestNewStores(),
      dispatchEffects: () => {},
      storage: createMemoryStorage(),
      urls: createTestUrls(),
      afterCommit: (event) => {
        events.push(event);
      },
      ownerNotifications: {
        discordWebhookAnswers: async () => discordAnswers,
        sendDiscordTest: async (webhookUrl, storeName) => {
          asked.push([webhookUrl, storeName]);
          return discordAnswers;
        },
        normalizePhone: (phone) => (phone.startsWith("06") ? `+33${phone.slice(1)}` : null),
      },
      reviewBooster: {
        access: async () => ({ reviews: true, automation }),
        searchPlaces: async (query) =>
          searchFailure
            ? { ok: false, failure: searchFailure }
            : { ok: true, results: [{ placeId: "place-1", name: query, address: "Brest" }] },
        placeDetails: async () => null,
      },
      marketplace: {
        launchCohortSize: () => 10,
        directoryMatches: async () => [{ businessId: "biz_offered" }],
      },
      platformAdminSettings: {
        update: async (store, input) => {
          asked.push([store.id, input]);
        },
      },
    };

    before(async () => {
      process.env.PLATFORM_ADMIN_EMAILS = `${STAFF}@sst.test`;
      database = await createTestDatabase("api_store_settings");
      louezDb = await import("@louez/db");
      orpc = await import("@orpc/server");
      routers = pick(await import("./index"));
      await louezDb.db
        .insert(louezDb.users)
        .values([OWNER, MEMBER, STAFF].map((id) => ({ id, email: `${id}@sst.test` })));
      await louezDb.db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: OWNER, role: "owner" },
        { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
        { storeId: STORE, userId: MEMBER, role: "member" },
      ]);
    });

    after(async () => {
      delete process.env.PLATFORM_ADMIN_EMAILS;
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(async () => {
      discordAnswers = true;
      automation = true;
      searchFailure = null;
      events.length = 0;
      asked.length = 0;
      const { db } = louezDb;
      await db.delete(louezDb.promoCodes);
      await db.delete(louezDb.storeMarketplaceChannels);
      await db.delete(louezDb.stores);
      await db.insert(louezDb.stores).values([
        {
          id: STORE,
          userId: OWNER,
          name: "Brest Surf",
          slug: "sst-a",
          reviewBoosterSettings: REVIEWS,
        },
        { id: OTHER_STORE, userId: OWNER, name: "Other", slug: "sst-b" },
      ]);
    });

    /** The procedures, as a signed-in user of a store calls them. */
    const client = (userId = OWNER, storeId = STORE) =>
      orpc.createRouterClient(routers, {
        path: ["dashboard"],
        context: {
          headers: new Headers({
            [SESSION_HEADER]: userId,
            cookie: `louez_active_store=${storeId}`,
          }),
          transport: "rpc",
          ports,
        },
      });

    const refusal = (call: Promise<unknown>) =>
      call.then(
        () => assert.fail("it should be refused"),
        (error: { message: string; data?: { code?: string; i18nKey?: string } }) =>
          error.data?.i18nKey ?? error.message,
      );

    const storeRow = async (id = STORE) => {
      const [row] = await louezDb.db.select().from(louezDb.stores).where(eq(louezDb.stores.id, id));
      assert.ok(row);
      return row;
    };
    const sections = () =>
      events.map((event) => event.type === "store.settingsUpdated" && event.section);
    const promoCodeOf = async (id: string) =>
      (await louezDb.db.select().from(louezDb.promoCodes).where(eq(louezDb.promoCodes.id, id)))[0];

    test("a member without manage_settings writes none of them", async () => {
      const member = client(MEMBER);
      for (const call of [
        () => member.promoCodes.create(PROMO),
        () => member.promoCodes.update({ promoCodeId: "any", promoCode: PROMO }),
        () => member.promoCodes.toggle({ promoCodeId: "any" }),
        () => member.promoCodes.delete({ promoCodeId: "any" }),
        () => member.notifications.updateDiscordWebhook({ webhookUrl: null }),
        () => member.notifications.testDiscordWebhook({}),
        () => member.notifications.updateOwnerPhone({ phone: null }),
        () => member.reviewBooster.updateSettings(REVIEWS),
        () => member.reviewBooster.updateTemplate({ subject: "Merci !" }),
        () => member.settings.resetInvoicingSetup({}),
        () =>
          member.platformAdmin.updateStoreSettings({
            trialDays: 0,
            discountPercent: 0,
            discountDurationMonths: 0,
            ...BILLING,
            loaded: BILLING,
          }),
      ]) {
        assert.equal(await refusal(call()), "errors.permissionDenied");
      }
      for (const call of [
        () => member.marketplace.enable({ acceptTerms: true }),
        () => member.marketplace.disable({}),
        () => member.marketplace.confirmClaim({ businessId: "biz_offered" }),
        () => member.marketplace.dismissClaim({}),
      ]) {
        assert.equal(await refusal(call()), "errors.unauthorized");
      }
      assert.deepEqual(events, []);
      assert.deepEqual(asked, []);
    });

    test("a demo store reaches no provider, and still writes its own rows", async () => {
      await louezDb.db
        .update(louezDb.stores)
        .set({ demoVertical: "surf" })
        .where(eq(louezDb.stores.id, STORE));
      const demo = client();
      for (const call of [
        () => demo.notifications.updateDiscordWebhook({ webhookUrl: null }),
        () => demo.notifications.testDiscordWebhook({}),
        () => demo.notifications.updateOwnerPhone({ phone: null }),
        () => demo.reviewBooster.updateSettings(REVIEWS),
        () => demo.reviewBooster.searchPlaces({ query: "Surf" }),
        () => demo.reviewBooster.getPlaceDetails({ placeId: "place-1" }),
        () => demo.marketplace.enable({ acceptTerms: true }),
        () => demo.marketplace.confirmClaim({ businessId: "biz_offered" }),
      ]) {
        assert.equal(await refusal(call()), "errors.demoStoreActionDisabled");
      }
      await demo.reviewBooster.updateTemplate({ subject: "Merci !" });
      await demo.promoCodes.create(PROMO);
    });

    test("a promo code is created in capitals, changed, switched and deleted", async () => {
      const { id } = await client().promoCodes.create(PROMO);
      const created = await promoCodeOf(id);
      assert.equal(created?.code, "SUMMER");
      assert.equal(created.value, "10.00");
      assert.deepEqual(created.startsAt, PROMO.startsAt);
      assert.equal(await refusal(client().promoCodes.create(PROMO)), "errors.promoCodeDuplicate");
      // The same word is free in another store.
      await client(OWNER, OTHER_STORE).promoCodes.create(PROMO);

      await client().promoCodes.update({
        promoCodeId: id,
        promoCode: { ...PROMO, type: "fixed", value: 5 },
      });
      assert.equal((await promoCodeOf(id))?.type, "fixed");
      await client().promoCodes.toggle({ promoCodeId: id });
      assert.equal((await promoCodeOf(id))?.isActive, false);
      await client().promoCodes.delete({ promoCodeId: id });
      assert.equal(await promoCodeOf(id), undefined);
      assert.deepEqual(sections(), Array(5).fill("promoCodes"));
    });

    test("another store's promo code stays as it is", async () => {
      const { id } = await client().promoCodes.create(PROMO);
      const other = client(OWNER, OTHER_STORE);
      assert.equal(await refusal(other.promoCodes.toggle({ promoCodeId: id })), "errors.notFound");
      await other.promoCodes.update({ promoCodeId: id, promoCode: { ...PROMO, value: 50 } });
      await other.promoCodes.delete({ promoCodeId: id });
      const kept = await promoCodeOf(id);
      assert.equal(kept?.value, "10.00");
      assert.equal(kept.isActive, true);
    });

    test("a Discord webhook is saved once Discord answers, tested, then disconnected", async () => {
      const { notifications } = client();
      assert.equal(await refusal(notifications.testDiscordWebhook({})), "errors.noDiscordWebhook");
      assert.equal(
        await refusal(notifications.updateDiscordWebhook({ webhookUrl: "https://evil.test/x" })),
        "errors.invalidWebhookUrl",
      );
      discordAnswers = false;
      assert.equal(
        await refusal(notifications.updateDiscordWebhook({ webhookUrl: WEBHOOK })),
        "errors.discordWebhookInvalid",
      );
      assert.equal((await storeRow()).discordWebhookUrl, null);

      discordAnswers = true;
      await notifications.updateDiscordWebhook({ webhookUrl: WEBHOOK });
      await notifications.testDiscordWebhook({});
      assert.deepEqual(asked, [[WEBHOOK, "Brest Surf"]]);
      discordAnswers = false;
      assert.equal(await refusal(notifications.testDiscordWebhook({})), "errors.discordTestFailed");
      await notifications.updateDiscordWebhook({ webhookUrl: " " });
      assert.equal((await storeRow()).discordWebhookUrl, null);
      assert.equal((await storeRow(OTHER_STORE)).discordWebhookUrl, null);
      assert.deepEqual(sections(), ["notifications", "notifications"]);
    });

    test("the owner's phone is stored in E.164, or removed", async () => {
      const { notifications } = client();
      assert.deepEqual(await notifications.updateOwnerPhone({ phone: "0612345678" }), {
        phone: "+33612345678",
      });
      assert.equal((await storeRow()).ownerPhone, "+33612345678");
      assert.equal(
        await refusal(notifications.updateOwnerPhone({ phone: "nope" })),
        "errors.invalidPhoneNumber",
      );
      assert.deepEqual(await notifications.updateOwnerPhone({ phone: null }), { phone: null });
      assert.equal((await storeRow()).ownerPhone, null);
    });

    // The Review Booster settings are one JSON column that the settings form and
    // the message template each patch: saves that run at once keep both.

    const reviews = async () => (await storeRow()).reviewBoosterSettings;

    test("the Review Booster form keeps the template saved before it", async () => {
      await client().reviewBooster.updateTemplate({ subject: "Merci !" });
      await client().reviewBooster.updateSettings({ ...REVIEWS, emailDelayHours: 48 });
      const settings = await reviews();
      assert.equal(settings?.emailDelayHours, 48);
      assert.equal(settings.template?.subject, "Merci !");
      assert.deepEqual(sections(), ["reviewBoosterTemplate", "reviewBooster"]);
    });

    test("a Review Booster template and the settings saved at once keep both", async () => {
      await raceOnLockedRow<unknown>(database, { table: "stores", id: STORE }, [
        () => client().reviewBooster.updateTemplate({ subject: "Merci !" }),
        () => client().reviewBooster.updateSettings({ ...REVIEWS, smsDelayHours: 6 }),
      ]);
      const settings = await reviews();
      assert.equal(settings?.template?.subject, "Merci !");
      assert.equal(settings.smsDelayHours, 6);
    });

    test("a downgrade allows passive reviews but blocks new reminders and template changes", async () => {
      automation = false;
      const { reviewBooster } = client();
      const denied = "errors.featureNotAvailable";
      assert.equal(await refusal(reviewBooster.updateTemplate({ subject: "Merci !" })), denied);
      assert.equal(
        await refusal(reviewBooster.updateSettings({ ...REVIEWS, autoSendThankYouSms: true })),
        denied,
      );
      await reviewBooster.updateSettings({
        ...REVIEWS,
        showReviewPromptInPortal: false,
        emailDelayHours: 48,
      });
      const settings = await reviews();
      assert.equal(settings?.showReviewPromptInPortal, false);
      assert.equal(settings.emailDelayHours, REVIEWS.emailDelayHours);
      assert.equal(settings.autoSendThankYouSms, false);
      assert.equal(settings.template, undefined);
    });

    test("disconnecting Google clears old automation flags even after a downgrade", async () => {
      automation = false;
      await client().reviewBooster.updateSettings({
        ...REVIEWS,
        enabled: false,
        googlePlaceId: null,
      });
      const settings = await reviews();
      assert.equal(settings?.autoSendThankYouEmail, false);
      assert.equal(settings.autoSendThankYouSms, false);
    });

    test("any member searches Google's listings", async () => {
      const { reviewBooster } = client(MEMBER);
      assert.deepEqual(await reviewBooster.searchPlaces({ query: "Surf" }), {
        results: [{ placeId: "place-1", name: "Surf", address: "Brest" }],
      });
      assert.deepEqual(await reviewBooster.getPlaceDetails({ placeId: "gone" }), { place: null });
    });

    test("a search Google does not answer is refused with why, never as no results", async () => {
      const { reviewBooster } = client(MEMBER);
      const expected: [GooglePlaceSearchFailure, string, number, boolean][] = [
        ["not_configured", "GOOGLE_PLACES_NOT_CONFIGURED", 409, false],
        ["denied", "GOOGLE_PLACES_DENIED", 409, false],
        ["quota_exceeded", "GOOGLE_PLACES_QUOTA_EXCEEDED", 429, true],
        ["temporary", "GOOGLE_PLACES_UNAVAILABLE", 409, true],
      ];
      for (const [failure, code, status, retryable] of expected) {
        searchFailure = failure;
        const error = await reviewBooster.searchPlaces({ query: "Surf" }).then(
          () => assert.fail("it should be refused"),
          (refused: { status: number; data?: { code?: string; retryable?: boolean } }) => refused,
        );
        assert.deepEqual(
          [error.data?.code, error.status, error.data?.retryable],
          [code, status, retryable],
        );
      }
    });

    test("the owner turns the marketplace on, claims an offered listing, and turns it off", async () => {
      const { marketplace } = client();
      const channel = async () =>
        louezDb.db.query.storeMarketplaceChannels.findFirst({
          where: eq(louezDb.storeMarketplaceChannels.storeId, STORE),
        });
      assert.equal(await refusal(marketplace.disable({})), "errors.marketplaceChannelNotFound");
      assert.deepEqual(events, []);

      await marketplace.enable({ acceptTerms: true });
      assert.equal((await channel())?.enabledByOwner, true);
      assert.equal(
        await refusal(marketplace.confirmClaim({ businessId: "biz_other" })),
        "errors.invalidData",
      );
      await marketplace.confirmClaim({ businessId: "biz_offered" });
      assert.equal((await channel())?.claimedBusinessId, "biz_offered");
      await marketplace.dismissClaim({});
      assert.equal((await channel())?.claimedBusinessId, null);
      await marketplace.disable({});
      assert.equal((await channel())?.enabledByOwner, false);
      assert.deepEqual(sections(), Array(4).fill("marketplace"));
    });

    test("only platform staff set a store's billing, its owner included", async () => {
      const input = {
        trialDays: 14,
        discountPercent: 0,
        discountDurationMonths: 0,
        ...BILLING,
        loaded: BILLING,
      };
      assert.equal(
        await refusal(client(OWNER).platformAdmin.updateStoreSettings(input)),
        "errors.permissionDenied",
      );
      await client(STAFF).platformAdmin.updateStoreSettings(input);
      assert.deepEqual(asked, [[STORE, input]]);
      const twoOpenBands = [
        { upToCount: null, priceCents: 1 },
        { upToCount: null, priceCents: 2 },
      ];
      await refusal(
        client(STAFF).platformAdmin.updateStoreSettings({
          ...input,
          payAsYouGoConfig: { ...BILLING.payAsYouGoConfig, tiers: twoOpenBands },
        }),
      );
      assert.equal(asked.length, 1);
    });

    test("the invoicing setup is reset in development, never in production", async () => {
      const profile = {
        legalName: "Brest Surf",
        legalForm: "SARL",
        companyNumber: "732829320",
        registeredAddress: "1 quai",
        registeredPostalCode: "29200",
        registeredCity: "Brest",
        country: "FR",
      };
      await louezDb.db.insert(louezDb.storeLegalProfiles).values([
        { storeId: STORE, ...profile },
        { storeId: OTHER_STORE, ...profile },
      ]);
      const environment = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      try {
        assert.equal(
          await refusal(client().settings.resetInvoicingSetup({})),
          "errors.unauthorized",
        );
      } finally {
        process.env.NODE_ENV = environment;
      }
      await client().settings.resetInvoicingSetup({});
      const left = await louezDb.db
        .select({ storeId: louezDb.storeLegalProfiles.storeId })
        .from(louezDb.storeLegalProfiles);
      assert.deepEqual(left, [{ storeId: OTHER_STORE }]);
      assert.deepEqual(sections(), ["invoicing"]);
    });
  },
);

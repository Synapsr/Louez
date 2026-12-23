import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { eq } from "drizzle-orm";

import {
  createTestDatabase,
  skipWithoutTestDatabase,
  type TestDatabase,
  waitForLockWaits,
} from "@louez/db/testing";

// A store its owner hid from search engines (`stores.allow_search_indexing` false) is
// never on the reeent marketplace: its checklist never completes, it is never a default
// publication candidate, its owner cannot turn its channel on, the catalog feed sends
// reeent the signal to delist it and none of its products, and the marketplace books
// nothing there. Hiding the store and turning its channel on lock the store row first,
// so whichever runs first, a hidden store is never published.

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

/** Hidden from the start. */
const HIDDEN = "mkt_hidden_0000000001";
/** Published and visible throughout. */
const VISIBLE = "mkt_visible_000000001";
/** Published, then hidden. */
const UNLISTED = "mkt_unlisted_00000001";
/** Hidden while its channel is turned on, the hiding first. */
const HIDE_FIRST = "mkt_hide_first_000001";
/** Turned on while it is hidden, the publication first. */
const ENABLE_FIRST = "mkt_enable_first_0001";
const STORES = [HIDDEN, VISIBLE, UNLISTED, HIDE_FIRST, ENABLE_FIRST];
const OWNER = "mkt_owner";

const SEARCH_INDEXING_DISABLED = "errors.marketplaceSearchIndexingDisabled";

describe(
  "stores hidden from search engines and the marketplace (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let catalog: typeof import("./catalog");
    let channel: typeof import("./marketplace-channel");
    let availability: typeof import("./marketplace-availability");
    let onlineStore: typeof import("./online-store");

    const feed = {
      getCanonicalUrl: (slug: string, path: string) => `https://${slug}.example.test${path}`,
      mediaBaseUrl: "https://media.example.test",
    };

    const slugOf = (storeId: string) => storeId.replaceAll("_", "-");
    const productOf = (storeId: string) => storeId.replace("mkt_", "prd_");

    /** Every store ticks every box of the checklist; search indexing aside. */
    before(async () => {
      database = await createTestDatabase("hidden_marketplace");
      louezDb = await import("@louez/db");
      catalog = await import("./catalog");
      channel = await import("./marketplace-channel");
      availability = await import("./marketplace-availability");
      onlineStore = await import("./online-store");
      const createdAt = new Date(Date.now() - 30 * 86_400_000);
      await louezDb.db.insert(louezDb.stores).values(
        STORES.map((id) => ({
          id,
          userId: OWNER,
          name: id,
          slug: slugOf(id),
          onboardingCompleted: true,
          allowSearchIndexing: id !== HIDDEN,
          address: "1 place du Marché, Nantes",
          latitude: "47.2184",
          longitude: "-1.5536",
          stripeAccountId: "acct_1",
          stripeChargesEnabled: true,
          cgv: "<p>Conditions de location</p>",
          createdAt,
        })),
      );
      await louezDb.db.insert(louezDb.products).values(
        STORES.map((storeId) => ({
          id: productOf(storeId),
          storeId,
          name: "Tente 3 places",
          price: "18.00",
          pricingMode: "day" as const,
          images: ["https://media.example.test/tente.jpg"],
        })),
      );
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    /** The owner hides the store in the online store editor. */
    const hide = (storeId: string) =>
      onlineStore.updateOnlineStore(
        {
          storeId,
          store: { id: storeId, name: storeId, slug: slugOf(storeId), ownerUserId: OWNER },
          afterCommit: () => {},
        },
        { seo: { allowSearchIndexing: false } },
      );

    /** The owner turns the store's channel on, accepting the marketplace terms. */
    const enable = (storeId: string) =>
      channel.enableMarketplaceChannel({
        storeId,
        source: "owner",
        connectedByUserId: OWNER,
        input: { acceptTerms: true },
      });

    const refusedAsHidden = (error: unknown) =>
      error instanceof Error && error.message === SEARCH_INDEXING_DISABLED;

    async function channelRow(storeId: string) {
      const { storeMarketplaceChannels: channels } = louezDb;
      const [row] = await louezDb.db.select().from(channels).where(eq(channels.storeId, storeId));
      return row;
    }

    async function allowsSearchIndexing(storeId: string) {
      const [row] = await louezDb.db
        .select({ allowSearchIndexing: louezDb.stores.allowSearchIndexing })
        .from(louezDb.stores)
        .where(eq(louezDb.stores.id, storeId));
      return row?.allowSearchIndexing;
    }

    test("the checklist of a hidden store never completes", async () => {
      const hidden = await channel.evaluateMarketplaceChecklist({
        storeId: HIDDEN,
        termsAcceptedAt: null,
        consentBasis: "terms_update",
      });
      assert.equal(hidden.searchIndexingAllowed, false);
      assert.equal(hidden.complete, false);
      const visible = await channel.evaluateMarketplaceChecklist({
        storeId: VISIBLE,
        termsAcceptedAt: null,
        consentBasis: "terms_update",
      });
      assert.equal(visible.searchIndexingAllowed, true);
      assert.equal(visible.complete, true);
    });

    test("a hidden store is never a default publication candidate", async () => {
      const candidates = await channel.listMarketplaceDefaultPublicationCandidates();
      assert.ok(candidates.some((candidate) => candidate.storeId === VISIBLE));
      assert.ok(!candidates.some((candidate) => candidate.storeId === HIDDEN));
    });

    test("a hidden store's owner cannot turn its channel on, and the default publication leaves it", async () => {
      await assert.rejects(enable(HIDDEN), refusedAsHidden);
      const skipped = await channel.enableMarketplaceChannel({
        storeId: HIDDEN,
        source: "default_publication",
      });
      assert.equal(skipped.channel, null);
      assert.equal(await channelRow(HIDDEN), undefined, "no channel was written");

      assert.equal((await enable(VISIBLE)).channel?.status, "published");
    });

    test("the catalog feed delists a hidden store whose channel still reads published", async () => {
      // A channel published by a write that skipped the online store editor and the
      // publication: the feed still never lists the store.
      await louezDb.db.insert(louezDb.storeMarketplaceChannels).values({
        storeId: HIDDEN,
        enabledByOwner: true,
        status: "published",
        publishedAt: new Date(Date.now() - 86_400_000),
      });

      const page = await catalog.listStoreSnapshots(feed);
      const statuses = new Map(page.data.map((store) => [store.id, store.channel.status]));
      assert.equal(statuses.get(VISIBLE), "published");
      assert.equal(statuses.get(HIDDEN), "disabled");
    });

    test("the catalog feed serves no product of a hidden store", async () => {
      const page = await catalog.listProductSnapshots(feed);
      assert.deepEqual(
        page.data.map((product) => product.storeId),
        [VISIBLE],
      );
    });

    test("the marketplace books nothing at a hidden store, even published", async () => {
      const store = await availability.loadMarketplaceBookingStore(HIDDEN);
      assert.equal(store.channelStatus, "published");
      assert.equal(store.allowSearchIndexing, false);
      assert.equal(availability.isMarketplaceBookable(store), false);
      assert.equal(
        availability.isMarketplaceBookable(await availability.loadMarketplaceBookingStore(VISIBLE)),
        true,
      );

      const result = await availability.availabilityMarketplaceBooking({
        input: {
          storeId: HIDDEN,
          items: [{ productId: productOf(HIDDEN), quantity: 1 }],
          windows: [
            {
              startAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
              endAt: new Date(Date.now() + 8 * 86_400_000).toISOString(),
            },
          ],
        },
      });
      assert.equal(result.windows[0]?.available, false);
      assert.deepEqual(result.windows[0]?.reasons, [
        { productId: productOf(HIDDEN), code: "channel_unpublished" },
      ]);
    });

    test("a published store hidden keeps its delisting signal through an attempt to turn it on, for the next sync", async () => {
      assert.equal((await enable(UNLISTED)).channel?.status, "published");
      // Every row the first sync reads dates from a minute ago: what changes next is
      // after where the sync stops, whatever the clock's second.
      const minuteAgo = new Date(Math.floor(Date.now() / 1000) * 1000 - 60_000);
      await louezDb.db.update(louezDb.stores).set({ updatedAt: minuteAgo });
      await louezDb.db.update(louezDb.storeMarketplaceChannels).set({ updatedAt: minuteAgo });

      const first = await catalog.listStoreSnapshots(feed);
      assert.equal(first.data.find((store) => store.id === UNLISTED)?.channel.status, "published");
      // An incremental sync resumes after the last snapshot it read.
      const last = first.data.at(-1);
      assert.ok(last);
      const cursor = Buffer.from(`${last.updatedAt}|${last.id}`, "utf8").toString("base64url");

      await hide(UNLISTED);
      const withdrawn = await channelRow(UNLISTED);
      assert.equal(withdrawn?.status, "paused");
      assert.ok(withdrawn?.disabledAt);

      await assert.rejects(enable(UNLISTED), refusedAsHidden);
      const kept = await channelRow(UNLISTED);
      assert.equal(kept?.status, "paused", "the delisting signal stays");
      assert.deepEqual(kept?.disabledAt, withdrawn.disabledAt);
      assert.equal(kept?.statusReason, channel.SEARCH_INDEXING_DISABLED_REASON);
      assert.equal(kept?.version, withdrawn.version);

      const next = await catalog.listStoreSnapshots({ ...feed, cursor });
      const unlisted = next.data.find((store) => store.id === UNLISTED);
      assert.equal(unlisted?.channel.status, "paused");
    });

    /**
     * Runs `first`, then `second` once `first` waits on the channel row another
     * connection holds, and lets them go once `second` waits too: `first` then holds
     * the store row, and `second` waits for it.
     */
    async function inOrder<A, B>(
      storeId: string,
      first: () => Promise<A>,
      second: () => Promise<B>,
    ) {
      const holder = await database.connect();
      try {
        await holder.beginTransaction();
        await holder.query(
          "SELECT id FROM `store_marketplace_channels` WHERE store_id = ? FOR UPDATE",
          [storeId],
        );
        const firstRun = first();
        let secondRun: Promise<B> | undefined;
        try {
          await waitForLockWaits(holder, database.name, 1);
          secondRun = second();
          await waitForLockWaits(holder, database.name, 2);
        } finally {
          await holder.commit();
        }
        return await Promise.allSettled([firstRun, secondRun]);
      } finally {
        await holder.end();
      }
    }

    test("hidden while its channel is turned on, the hiding first: the publication is refused", async () => {
      await louezDb.db.insert(louezDb.storeMarketplaceChannels).values({
        storeId: HIDE_FIRST,
        enabledByOwner: true,
        status: "published",
        publishedAt: new Date(Date.now() - 86_400_000),
      });

      // The hiding locks the store row, then waits for the channel row; the
      // publication waits for the store row.
      const [hiding, enabling] = await inOrder(
        HIDE_FIRST,
        () => hide(HIDE_FIRST),
        () => enable(HIDE_FIRST),
      );
      assert.equal(hiding.status, "fulfilled");
      assert.equal(enabling.status, "rejected");
      assert.ok(enabling.status === "rejected" && refusedAsHidden(enabling.reason));
      assert.equal(await allowsSearchIndexing(HIDE_FIRST), false);
      assert.equal((await channelRow(HIDE_FIRST))?.status, "paused");
    });

    test("turned on while it is hidden, the publication first: the hiding withdraws what it published", async () => {
      // The owner turned the channel off before it was ever published.
      await louezDb.db.insert(louezDb.storeMarketplaceChannels).values({
        storeId: ENABLE_FIRST,
        enabledByOwner: false,
        status: "disabled",
        statusReason: "disabled_by_owner",
      });

      // The publication locks the store row, then waits for the channel row; the
      // hiding waits for the store row.
      const [enabling, hiding] = await inOrder(
        ENABLE_FIRST,
        () => enable(ENABLE_FIRST),
        () => hide(ENABLE_FIRST),
      );
      assert.equal(enabling.status, "fulfilled");
      assert.equal(hiding.status, "fulfilled");
      assert.equal(await allowsSearchIndexing(ENABLE_FIRST), false);
      const row = await channelRow(ENABLE_FIRST);
      assert.ok(row?.publishedAt, "the publication went through");
      assert.equal(row?.status, "paused", "then the hiding withdrew it");
      assert.equal(row?.statusReason, channel.SEARCH_INDEXING_DISABLED_REASON);
    });
  },
);

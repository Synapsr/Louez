import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// A store its owner hid from search engines (`stores.allow_search_indexing` false) is
// never on the reeent marketplace: its checklist never completes, it is never a default
// publication candidate, its owner cannot publish it, the catalog feed sends reeent the
// signal to delist it and none of its products, and the marketplace books nothing there.

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils", "@louez/utils/sanitize-rich-text"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

const HIDDEN = "mkt_hidden";
const VISIBLE = "mkt_visible";
const STORES = [HIDDEN, VISIBLE];

describe(
  "stores hidden from search engines and the marketplace (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let catalog: typeof import("./catalog");
    let channel: typeof import("./marketplace-channel");
    let availability: typeof import("./marketplace-availability");

    const feed = {
      getCanonicalUrl: (slug: string, path: string) => `https://${slug}.example.test${path}`,
      mediaBaseUrl: "https://media.example.test",
    };

    /** Both stores tick every box of the checklist but search indexing. */
    before(async () => {
      database = await createTestDatabase("hidden_marketplace");
      louezDb = await import("@louez/db");
      catalog = await import("./catalog");
      channel = await import("./marketplace-channel");
      availability = await import("./marketplace-availability");
      const createdAt = new Date(Date.now() - 30 * 86_400_000);
      await louezDb.db.insert(louezDb.stores).values(
        STORES.map((id) => ({
          id,
          userId: `owner_${id}`,
          name: id,
          slug: id.replace("_", "-"),
          onboardingCompleted: true,
          allowSearchIndexing: id === VISIBLE,
          address: "1 place du Marché, Nantes",
          latitude: "47.2184",
          longitude: "-1.5536",
          stripeChargesEnabled: true,
          cgv: "<p>Conditions de location</p>",
          createdAt,
        })),
      );
      await louezDb.db.insert(louezDb.products).values(
        STORES.map((storeId) => ({
          id: `product_${storeId}`,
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

    test("the checklist of a hidden store never completes, with search indexing its reason", async () => {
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

    test("a hidden store's owner cannot publish it, nor move it to pending", async () => {
      const hidden = await channel.enableMarketplaceChannel({
        storeId: HIDDEN,
        source: "owner",
        connectedByUserId: `owner_${HIDDEN}`,
        input: { acceptTerms: true },
      });
      assert.equal(hidden.channel?.status, "setup_required");
      assert.equal(hidden.channel?.statusReason, channel.SEARCH_INDEXING_DISABLED_REASON);
      assert.equal(hidden.channel?.publishedAt, null);

      const visible = await channel.enableMarketplaceChannel({
        storeId: VISIBLE,
        source: "owner",
        connectedByUserId: `owner_${VISIBLE}`,
        input: { acceptTerms: true },
      });
      assert.equal(visible.channel?.status, "published");
    });

    test("the catalog feed delists a hidden store whose channel still reads published", async () => {
      // A channel published before its store was hidden by a write that skipped the
      // online store editor: the feed still never lists it.
      await louezDb.db
        .update(louezDb.storeMarketplaceChannels)
        .set({ status: "published", publishedAt: new Date(Date.now() - 86_400_000) })
        .where(eq(louezDb.storeMarketplaceChannels.storeId, HIDDEN));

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
          items: [{ productId: `product_${HIDDEN}`, quantity: 1 }],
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
        { productId: `product_${HIDDEN}`, code: "channel_unpublished" },
      ]);
    });
  },
);

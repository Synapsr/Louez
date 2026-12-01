import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";

// The sitemap of a store subdomain, read without a request: empty for a store its
// owner hid from search engines, without a single product read.

mock.module("next/server", { namedExports: { connection: async () => {} } });

let productReads = 0;
mock.module("@louez/db", {
  namedExports: {
    db: {
      query: {
        products: {
          findMany: async () => {
            productReads += 1;
            return [{ id: "p1", slug: "tente-3-places", updatedAt: new Date("2026-11-01") }];
          },
        },
      },
    },
    products: {},
  },
});
mock.module("@/lib/seo", {
  namedExports: {
    getCanonicalUrl: (slug: string, path = "") => `https://${slug}.example.test${path}`,
  },
});
mock.module("@/lib/storefront/catalog.queries", {
  namedExports: { loadCatalogCategories: async () => ({ categories: [] }) },
});

interface HostStore {
  id: string;
  slug: string;
  cgv: string | null;
  updatedAt: Date;
  demoVertical: string | null;
  allowSearchIndexing: boolean;
}
const INDEXABLE: HostStore = {
  id: "s1",
  slug: "atelier-rando",
  cgv: null,
  updatedAt: new Date("2026-11-01"),
  demoVertical: null,
  allowSearchIndexing: true,
};
let hostStore: HostStore | null = INDEXABLE;
mock.module("@/lib/util.storefront-host", {
  namedExports: { resolveStoreFromHost: async () => hostStore },
});

afterEach(() => {
  hostStore = INDEXABLE;
  productReads = 0;
});

test("a store that allows indexing lists its pages and products", async () => {
  const { default: sitemap } = await import("./sitemap");
  const entries = await sitemap();
  assert.ok(entries.some((entry) => entry.url === "https://atelier-rando.example.test"));
  assert.ok(entries.some((entry) => entry.url.endsWith("/product/tente-3-places")));
  assert.equal(productReads, 1);
});

test("a store hidden from search engines has an empty sitemap", async () => {
  hostStore = { ...INDEXABLE, allowSearchIndexing: false };
  const { default: sitemap } = await import("./sitemap");
  assert.deepEqual(await sitemap(), []);
  assert.equal(productReads, 0);
});

test("a host that serves no store has an empty sitemap", async () => {
  hostStore = null;
  const { default: sitemap } = await import("./sitemap");
  assert.deepEqual(await sitemap(), []);
});

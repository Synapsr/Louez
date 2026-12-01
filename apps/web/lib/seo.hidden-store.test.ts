import assert from "node:assert/strict";
import { test } from "node:test";

import { generateProductMetadata, generateStoreMetadata } from "./seo";

// A store its owner hid from search engines (`allowSearchIndexing: false`): every page
// says noindex, nofollow, the pages a store would open to search engines included, and
// a funnel page's "noindex, follow" gives way to it.

const store = { id: "s1", name: "Atelier Rando", slug: "atelier-rando" };
const hidden = { ...store, allowSearchIndexing: false };
const product = {
  id: "p1",
  name: "Tente 3 places",
  slug: "tente-3-places",
  price: "18.00",
  quantity: 4,
};
const NO_INDEX_NO_FOLLOW = { index: false, follow: false };

test("a hidden store's home, catalog and category pages are noindex, nofollow", () => {
  for (const path of ["", "/catalog", "/catalog?category=tentes", "/about"]) {
    assert.deepEqual(generateStoreMetadata(hidden, { path }).robots, NO_INDEX_NO_FOLLOW, path);
  }
});

test("a hidden store's funnel pages are nofollow too", () => {
  const metadata = generateStoreMetadata(hidden, { path: "/checkout", noIndex: true });
  assert.deepEqual(metadata.robots, NO_INDEX_NO_FOLLOW);
});

test("a hidden store's product page is noindex, nofollow", () => {
  const metadata = generateProductMetadata(hidden, product, {
    title: "Tente 3 places",
    description: "Tente légère pour le bivouac",
  });
  assert.deepEqual(metadata.robots, NO_INDEX_NO_FOLLOW);
});

test("a store that allows indexing, or predates the setting, stays indexable", () => {
  for (const seo of [store, { ...store, allowSearchIndexing: true }]) {
    assert.equal((generateStoreMetadata(seo).robots as { index?: boolean }).index, true);
    const productPage = generateProductMetadata(seo, product, {
      title: "Tente 3 places",
      description: "Tente légère pour le bivouac",
    });
    assert.equal((productPage.robots as { index?: boolean }).index, true);
  }
});

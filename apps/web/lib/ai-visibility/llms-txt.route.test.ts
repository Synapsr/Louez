import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, test } from "node:test";
import { pathToFileURL } from "node:url";

// `/llms.txt` and `/llms-full.txt` of a store subdomain, read without a request: a
// store its owner hid from search engines answers 404 before anything else is read.

interface Store {
  id: string;
  slug: string;
  demoVertical: string | null;
  allowSearchIndexing: boolean;
}
interface Fixture {
  store: Store | null;
  entitlementChecks: number;
}
const INDEXABLE: Store = {
  id: "s1",
  slug: "atelier-rando",
  demoVertical: null,
  allowSearchIndexing: true,
};
const fixture: Fixture = { store: INDEXABLE, entitlementChecks: 0 };
Reflect.set(globalThis, "__llmsTxtFixture", fixture);

// The route imports "server-only", which throws outside Next, and reads the store, the
// request and the feature's entitlement: each is a stub reading the fixture above. The
// store has no AI visibility, so the answer is a 404 either way; the count of checks
// says whether the route went that far.
const STUBS: Record<string, string> = {
  "next/headers": "export const headers = async () => new Headers();",
  "next/server": "export const connection = async () => {};",
  "@louez/db":
    "export const db = { query: { products: { findMany: async () => [] } } }; export const products = {};",
  "@/lib/seo": 'export const getCanonicalUrl = () => ""; export const getProductPath = () => "";',
  "@/lib/ai-visibility/count-ai-crawl": "export const countAiCrawl = () => {};",
  "@/lib/util.storefront-host":
    "export const resolveStoreFromHost = async () => globalThis.__llmsTxtFixture.store;",
  "@/lib/storefront/get-store-by-slug":
    "export const getStoreBySlug = async () => globalThis.__llmsTxtFixture.store;",
  "@/lib/ai-visibility/entitlement":
    "export const canUseAiVisibility = async () => { globalThis.__llmsTxtFixture.entitlementChecks += 1; return false; };",
};
const directory = mkdtempSync(join(tmpdir(), "louez-llms-txt-"));
after(() => rmSync(directory, { recursive: true }));
const stubUrls = new Map(
  Object.entries(STUBS).map(([specifier, source], index) => {
    const path = join(directory, `stub-${index}.mjs`);
    writeFileSync(path, source);
    return [specifier, pathToFileURL(path).href];
  }),
);
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    if (specifier === "server-only") return { url: "node:module", shortCircuit: true };
    const stub = stubUrls.get(specifier);
    if (stub) return { url: stub, shortCircuit: true };
    return next(specifier, context);
  },
});

afterEach(() => {
  fixture.store = INDEXABLE;
  fixture.entitlementChecks = 0;
});

test("a store hidden from search engines answers 404 for llms.txt and llms-full.txt", async () => {
  fixture.store = { ...INDEXABLE, allowSearchIndexing: false };
  const { respondWithLlmsTxt } = await import("./llms-txt.route");
  for (const full of [false, true]) {
    assert.equal((await respondWithLlmsTxt(full)).status, 404);
  }
  assert.equal(fixture.entitlementChecks, 0);
});

test("a host that serves no store answers 404", async () => {
  fixture.store = null;
  const { respondWithLlmsTxt } = await import("./llms-txt.route");
  assert.equal((await respondWithLlmsTxt(false)).status, 404);
  assert.equal(fixture.entitlementChecks, 0);
});

test("a store that allows indexing goes on to the feature's own check", async () => {
  const { respondWithLlmsTxt } = await import("./llms-txt.route");
  assert.equal((await respondWithLlmsTxt(false)).status, 404);
  assert.equal(fixture.entitlementChecks, 1);
});

import assert from "node:assert/strict";
import { before, beforeEach, describe, mock, test } from "node:test";

import { SIGNED_OUT_SESSION } from "./session-summary";

// The session the Louez app hears: signed out only when nobody is signed in,
// never because the session or the store could not be read.

let readSession: () => Promise<unknown> = async () => null;
let readStore: () => Promise<unknown> = async () => null;

mock.module("@/lib/auth", { namedExports: { auth: () => readSession() } });
mock.module("@/lib/store-context", { namedExports: { getCurrentStore: () => readStore() } });
mock.module("@/lib/marketplace-listing-url.server", {
  namedExports: { getMarketplaceListingUrl: async () => null },
});
mock.module("@/lib/storefront-url", {
  namedExports: { getStorefrontUrl: (slug: string) => `https://${slug}.louez.test` },
});
mock.module("@/lib/native/session-key.server", {
  namedExports: { nativeSessionKey: (sessionId: string) => `key-${sessionId}` },
});

let getNativeSessionSummary: typeof import("./session-summary.server").getNativeSessionSummary;

before(async () => {
  ({ getNativeSessionSummary } = await import("./session-summary.server"));
});

beforeEach(() => {
  readSession = async () => ({ sessionId: "s1", user: { id: "alice" } });
  readStore = async () => ({ id: "store-1", slug: "velo-brest", signupOrigin: null });
});

describe("getNativeSessionSummary", () => {
  test("says who is signed in and the store", async () => {
    assert.deepEqual(await getNativeSessionSummary(), {
      signedIn: true,
      userId: "alice",
      sessionKey: "key-s1",
      storeId: "store-1",
      storeUrl: "https://velo-brest.louez.test",
    });
  });

  test("says signed out when nobody is signed in", async () => {
    readSession = async () => null;
    assert.deepEqual(await getNativeSessionSummary(), SIGNED_OUT_SESSION);
  });

  test("says nothing when the session could not be read", async () => {
    readSession = async () => {
      throw new Error("connection reset");
    };
    assert.equal(await getNativeSessionSummary(), null);
  });

  test("says nothing when the store could not be read", async () => {
    readStore = async () => {
      throw new Error("connection reset");
    };
    assert.equal(await getNativeSessionSummary(), null);
  });
});

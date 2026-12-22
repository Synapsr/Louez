import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";

import type { PlaceLookup } from "./index";
import { forgetPlaceFailure, isPlaceGone } from "./util.place-failures";

// A storefront asks for its Google listing at each visit. What Google answered
// is kept, a refusal included: visits must not each call Google again.

const PLACE = "place-1";
const DAY = 24 * 60 * 60 * 1000;

const row = (expiresAt: Date) => ({
  placeId: PLACE,
  name: "Ar Mor Location",
  address: "Brest",
  rating: "4.8",
  reviewCount: 120,
  reviews: [],
  mapsUrl: null,
  expiresAt,
});

let cached: ReturnType<typeof row> | undefined;
let answer: PlaceLookup;
let calls = 0;
let writes = 0;

mock.module("@louez/db", {
  namedExports: {
    googlePlacesCache: {},
    db: {
      query: { googlePlacesCache: { findFirst: async () => cached } },
      insert: () => ({
        values: () => ({
          onDuplicateKeyUpdate: async () => {
            writes += 1;
          },
        }),
      }),
    },
  },
});
mock.module("@/env", { namedExports: { env: {} } });
mock.module("@/lib/evlog", { namedExports: { log: { error: () => undefined } } });
mock.module(new URL("./index.ts", import.meta.url).href, {
  namedExports: {
    lookupPlaceDetails: async () => {
      calls += 1;
      return answer;
    },
  },
});

let getCachedPlaceDetails: typeof import("./cache").getCachedPlaceDetails;
before(async () => {
  ({ getCachedPlaceDetails } = await import("./cache"));
});
beforeEach(() => {
  cached = undefined;
  calls = 0;
  writes = 0;
  forgetPlaceFailure(PLACE);
});

test("a listing Google no longer knows is asked for once, not at each visit", async () => {
  answer = { details: null, failure: "gone" };
  for (let visit = 0; visit < 3; visit += 1) {
    assert.equal(await getCachedPlaceDetails(PLACE), null);
  }
  assert.equal(calls, 1);
  assert.equal(isPlaceGone(PLACE), true);
});

test("the last known details still show while Google is left alone", async () => {
  answer = { details: null, failure: "gone" };
  cached = row(new Date(Date.now() - DAY));
  for (let visit = 0; visit < 3; visit += 1) {
    assert.equal((await getCachedPlaceDetails(PLACE))?.name, "Ar Mor Location");
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.equal(calls, 1);
});

test("an answer from Google is stored and clears the failure", async () => {
  answer = { details: null, failure: "gone" };
  await getCachedPlaceDetails(PLACE);
  forgetPlaceFailure(PLACE);

  answer = {
    details: {
      placeId: PLACE,
      name: "Ar Mor Location",
      address: "Brest",
      rating: 4.8,
      reviewCount: 120,
      reviews: [],
      mapsUrl: "https://example.com",
    },
  };
  assert.equal((await getCachedPlaceDetails(PLACE))?.rating, 4.8);
  assert.equal(writes, 1);
  assert.equal(isPlaceGone(PLACE), false);
});

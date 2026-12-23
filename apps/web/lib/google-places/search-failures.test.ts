import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";

import type { PlaceSearchFailure } from "./index";

// A search Google did not answer is not a search without results: the page
// says why (no key here, a refused key, a spent quota, Google unreachable).

const env: { GOOGLE_PLACES_API_KEY?: string } = {};
mock.module("@/env", { namedExports: { env } });

const realFetch = globalThis.fetch;
let answer: () => Response | Promise<Response>;
let calls = 0;

let places: typeof import("./index");
before(async () => {
  places = await import("./index");
  globalThis.fetch = async (_input, init) => {
    calls += 1;
    assert.ok(init?.signal instanceof AbortSignal, "every call to Google has a timeout");
    return answer();
  };
});
beforeEach(() => {
  env.GOOGLE_PLACES_API_KEY = "server-key";
  calls = 0;
});
after(() => {
  globalThis.fetch = realFetch;
});

const google =
  (body: unknown, status = 200) =>
  () =>
    Response.json(body, { status });
const timeout = () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError"));

test("an instance without a key is not configured, and asks Google nothing", async () => {
  for (const key of [undefined, "", "   "]) {
    env.GOOGLE_PLACES_API_KEY = key;
    assert.equal(places.isGooglePlacesConfigured(), false);
    assert.deepEqual(await places.searchPlaces("Ar Mor"), { ok: false, failure: "not_configured" });
  }
  assert.equal(calls, 0);

  env.GOOGLE_PLACES_API_KEY = "server-key";
  assert.equal(places.isGooglePlacesConfigured(), true);
});

test("no listing found is an answer, not a failure", async () => {
  for (const body of [
    { status: "ZERO_RESULTS", results: [] },
    { status: "ZERO_RESULTS" },
    { status: "OK", results: [] },
  ]) {
    answer = google(body);
    assert.deepEqual(await places.searchPlaces("Ar Mor"), { ok: true, results: [] });
  }
  assert.deepEqual(await places.searchPlaces("A"), { ok: true, results: [] });
});

test("each refusal from Google says why", async () => {
  const cases: [() => Response | Promise<Response>, PlaceSearchFailure][] = [
    [
      google({ status: "REQUEST_DENIED", error_message: "The provided API key is invalid." }),
      "denied",
    ],
    [google({ status: "OVER_QUERY_LIMIT" }), "quota_exceeded"],
    [
      google({
        status: "OVER_QUERY_LIMIT",
        error_message: "You have exceeded your daily request quota for this API.",
      }),
      "quota_exceeded",
    ],
    // A project without billing is refused, not asked to wait.
    [
      google({
        status: "OVER_QUERY_LIMIT",
        error_message:
          "You must enable Billing on the Google Cloud Project at https://console.cloud.google.com/project/_/billing/enable",
      }),
      "denied",
    ],
    [google({ status: "OVER_DAILY_LIMIT" }), "quota_exceeded"],
    [google({ status: "UNKNOWN_ERROR" }), "temporary"],
    [google({ status: "INVALID_REQUEST" }), "temporary"],
    [google({ status: "OK", results: [] }, 503), "temporary"],
    // An `OK` answer without its list of results is not "no listing".
    [google({ status: "OK" }), "temporary"],
    [google({ status: "OK", results: { place_id: "place-1" } }), "temporary"],
    [() => new Response("<html>Bad gateway</html>", { status: 200 }), "temporary"],
    [timeout, "temporary"],
    [() => Promise.reject(new TypeError("fetch failed")), "temporary"],
  ];
  for (const [googleAnswer, failure] of cases) {
    answer = googleAnswer;
    assert.deepEqual(await places.searchPlaces("Ar Mor"), { ok: false, failure });
  }
});

test("a listing's details Google does not give in time, or with an HTTP error, are a temporary failure", async () => {
  for (const googleAnswer of [timeout, google({ status: "OK", result: {} }, 500)]) {
    answer = googleAnswer;
    assert.deepEqual(await places.lookupPlaceDetails("place-1"), {
      details: null,
      failure: "temporary",
    });
  }
});

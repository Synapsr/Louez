import assert from "node:assert/strict";
import { before, mock, test } from "node:test";

import type { PlaceSearchResult } from "./index";

// The search's photos are shown by the browser. Google's photo endpoint takes
// the server's API key in its address: the page gets where it redirects, never
// that address.

const KEY = "server-secret-key";
mock.module("@/env", { namedExports: { env: { GOOGLE_PLACES_API_KEY: KEY } } });

const realFetch = globalThis.fetch;
let photoAnswer: () => Response | Promise<Response>;

let searchPlaces: (query: string) => Promise<PlaceSearchResult[]>;
before(async () => {
  const places = await import("./index");
  searchPlaces = async (query) => {
    const search = await places.searchPlaces(query);
    assert.ok(search.ok, "Google answered the search");
    return search.results;
  };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get("key"), KEY);
    if (url.pathname.endsWith("/place/photo")) return photoAnswer();
    return Response.json({
      status: "OK",
      results: [
        {
          place_id: "place-1",
          name: "Ar Mor Location",
          formatted_address: "Brest",
          photos: [{ photo_reference: "ref-1" }],
        },
        { place_id: "place-2", name: "Sans photo", formatted_address: "Brest" },
      ],
    });
  };
});
test.after(() => {
  globalThis.fetch = realFetch;
});

const redirectTo = (location: string) => () =>
  new Response(null, { status: 302, headers: { location } });

test("gives the image's own address, without the API key", async () => {
  photoAnswer = redirectTo("https://lh3.googleusercontent.com/places/abc=s1600-w100");
  const places = await searchPlaces("Ar Mor");
  assert.equal(places[0]?.photoUrl, "https://lh3.googleusercontent.com/places/abc=s1600-w100");
  assert.equal(places[1]?.photoUrl, undefined);
  assert.ok(!JSON.stringify(places).includes(KEY));
});

test("shows no photo when Google refuses, fails or redirects elsewhere", async () => {
  for (const answer of [
    () => new Response(null, { status: 403 }),
    () => Promise.reject(new Error("timeout")),
    redirectTo(`https://maps.googleapis.com/maps/api/place/photo?key=${KEY}`),
    redirectTo("/relative"),
  ]) {
    photoAnswer = answer;
    const places = await searchPlaces("Ar Mor");
    assert.equal(places.length, 2, "the places are still listed");
    assert.equal(places[0]?.photoUrl, undefined);
    assert.ok(!JSON.stringify(places).includes(KEY));
  }
});

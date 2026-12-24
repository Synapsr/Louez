import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, describe, mock, test } from "node:test";

// @louez/utils is a CommonJS workspace package: its named exports are not
// statically visible to the ESM loader, so hand them over through require.
const require = createRequire(import.meta.url);
const utils: Record<string, unknown> = require("@louez/utils");
mock.module("@louez/utils", { namedExports: utils });

const { getRouteDistance } = await import("./distance");

const TRIP = {
  originLatitude: 47.2125,
  originLongitude: -1.5592,
  destinationLatitude: 47.2969,
  destinationLongitude: -1.4901,
  googlePlacesApiKey: "test",
};

describe("the distance of a delivery trip", () => {
  const { fetch, console } = globalThis;
  afterEach(() => {
    globalThis.fetch = fetch;
    globalThis.console = console;
  });
  const answer = (body: unknown) => {
    globalThis.fetch = async () => Response.json(body);
  };

  test("keeps the metres of the route", async () => {
    answer({ routes: [{ distanceMeters: 16_104 }] });
    assert.deepEqual(await getRouteDistance(TRIP), { distanceKm: 16.104, source: "route" });
  });

  test("without a route, is the straight line, to the metre", async () => {
    globalThis.console = { ...console, warn: () => {} };
    answer({ routes: [] });
    const { distanceKm, source } = await getRouteDistance(TRIP);
    assert.equal(source, "haversine");
    assert.ok(distanceKm > 10 && distanceKm < 11);
    assert.equal(distanceKm, Number(distanceKm.toFixed(3)));
  });
});

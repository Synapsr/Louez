import assert from "node:assert/strict";
import { test } from "node:test";

import { calculateHaversineDistance } from "./geo";

test("a distance as the crow flies is measured to the metre", () => {
  const north = (km: number) => 47.2125 + (km / 6371) * (180 / Math.PI);
  assert.equal(calculateHaversineDistance(47.2125, -1.5592, north(16.1044), -1.5592), 16.104);
  assert.equal(calculateHaversineDistance(47.2125, -1.5592, north(16.1036), -1.5592), 16.104);
  assert.equal(calculateHaversineDistance(47.2125, 0, 47.2125, 0), 0);
});

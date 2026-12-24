import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mock, test } from "node:test";

// @louez/utils is a CommonJS workspace package: its named exports are not
// statically visible to the ESM loader, so hand them over through require.
const utils: Record<string, unknown> = createRequire(import.meta.url)("@louez/utils");
mock.module("@louez/utils", { namedExports: utils });

const { sameMomentLastMonth } = await import("./sales-window");

test("the month-to-date comparison stops at the same moment one month earlier", () => {
  assert.equal(
    sameMomentLastMonth(new Date("2026-11-10T14:00:00.000Z"), "UTC").toISOString(),
    "2026-10-10T14:00:00.000Z",
  );
});

test("the 31st compares to the last day of a shorter previous month", () => {
  assert.equal(
    sameMomentLastMonth(new Date("2026-03-31T10:00:00.000Z"), "UTC").toISOString(),
    "2026-02-28T10:00:00.000Z",
  );
});

test("on the store's clock: 1 December, 00:30 in Paris compares to 1 November, 00:30", () => {
  assert.equal(
    sameMomentLastMonth(new Date("2026-11-30T23:30:00.000Z"), "Europe/Paris").toISOString(),
    "2026-10-31T23:30:00.000Z",
  );
});

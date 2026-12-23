import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

import { z } from "zod";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

const { RESERVATION_LIST_COLUMNS } = await import("@louez/types");
const { DEFAULT_RESERVATION_LIST_SETTINGS } = await import("@louez/validations");
const { updateReservationListInput } = await import("./settings");

// PATCH /settings/reservation-list takes a layout as the store saves it
// (`reservationListSettingsSchema`), with its columns described for the API.

describe("updateReservationListInput", () => {
  test("takes a layout, whole or in part", () => {
    assert.ok(updateReservationListInput.safeParse(DEFAULT_RESERVATION_LIST_SETTINGS).success);
    assert.ok(
      updateReservationListInput.safeParse({ columns: [{ id: "amount", visible: false }] }).success,
    );
  });

  test("refuses an unknown column, a column twice, none shown or anything beside", () => {
    for (const value of [
      { columns: [] },
      { columns: [{ id: "margin", visible: true }] },
      {
        columns: [
          { id: "amount", visible: true },
          { id: "amount", visible: false },
        ],
      },
      { columns: RESERVATION_LIST_COLUMNS.map((id) => ({ id, visible: false })) },
      { columns: [{ id: "amount", visible: true, width: 120 }] },
      { columns: [{ id: "amount", visible: true }], density: "compact" },
    ]) {
      assert.equal(
        updateReservationListInput.safeParse(value).success,
        false,
        JSON.stringify(value),
      );
    }
  });

  test("describes its columns in the API's schema, and takes nothing else", () => {
    const schema = z.toJSONSchema(updateReservationListInput);
    assert.equal(schema.additionalProperties, false);
    assert.match(JSON.stringify(schema), /Each column at most once, at least one shown/);
  });
});

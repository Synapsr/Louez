import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { RESERVATION_LIST_COLUMNS, type ReservationListSettings } from "@louez/types";

import {
  DEFAULT_RESERVATION_LIST_SETTINGS,
  completeReservationListColumns,
  isSameReservationListSettings,
  normalizeReservationListSettings,
  reservationListSettingsSchema,
} from "./reservation-list";

const order = (settings: ReservationListSettings) => settings.columns.map((column) => column.id);
const shown = (settings: ReservationListSettings) =>
  settings.columns.filter((column) => column.visible).map((column) => column.id);

describe("DEFAULT_RESERVATION_LIST_SETTINGS", () => {
  test("every column in its default order, the items hidden", () => {
    assert.deepEqual(order(DEFAULT_RESERVATION_LIST_SETTINGS), [...RESERVATION_LIST_COLUMNS]);
    assert.deepEqual(shown(DEFAULT_RESERVATION_LIST_SETTINGS), [
      "number",
      "customer",
      "status",
      "startDate",
      "endDate",
      "amount",
      "paymentStatus",
    ]);
  });
});

describe("completeReservationListColumns", () => {
  test("keeps the order given, then the columns left out in the default order", () => {
    const columns = completeReservationListColumns([
      { id: "amount", visible: true },
      { id: "number", visible: false },
    ]);
    assert.deepEqual(
      columns.map((column) => column.id),
      ["amount", "number", "customer", "status", "startDate", "endDate", "paymentStatus", "items"],
    );
    assert.equal(columns.find((column) => column.id === "number")?.visible, false);
    assert.equal(columns.find((column) => column.id === "items")?.visible, false, "its default");
    assert.equal(columns.find((column) => column.id === "customer")?.visible, true, "its default");
  });
});

describe("normalizeReservationListSettings", () => {
  test("reads a full layout as it is", () => {
    const layout: ReservationListSettings = {
      columns: [...DEFAULT_RESERVATION_LIST_SETTINGS.columns]
        .reverse()
        .map((column) => ({ ...column, visible: true })),
    };
    assert.deepEqual(normalizeReservationListSettings(layout), layout);
  });

  test("drops unknown columns, repeats and malformed entries; completes a partial order", () => {
    const settings = normalizeReservationListSettings({
      columns: [
        { id: "endDate", visible: true },
        { id: "deposit", visible: true },
        { id: "endDate", visible: false },
        { id: "customer" },
        "number",
        null,
        { id: "status", visible: "yes" },
        { id: "items", visible: true, width: 200 },
      ],
    });
    assert.deepEqual(order(settings), [
      "endDate",
      "items",
      "number",
      "customer",
      "status",
      "startDate",
      "amount",
      "paymentStatus",
    ]);
    assert.equal(settings.columns[0]?.visible, true, "the first entry of a column wins");
    assert.deepEqual(
      Object.keys(settings.columns[1] ?? {}).sort(),
      ["id", "visible"],
      "nothing else is kept",
    );
  });

  test("anything that is not a layout, or shows nothing, reads as the fallback", () => {
    const fallback: ReservationListSettings = {
      columns: DEFAULT_RESERVATION_LIST_SETTINGS.columns.map((column) => ({
        ...column,
        visible: column.id === "number",
      })),
    };
    for (const value of [
      null,
      undefined,
      "columns",
      42,
      [],
      {},
      { columns: "number" },
      { columns: [] },
      { columns: [{ id: "deposit", visible: true }] },
      { columns: RESERVATION_LIST_COLUMNS.map((id) => ({ id, visible: false })) },
    ]) {
      assert.deepEqual(
        normalizeReservationListSettings(value, fallback),
        fallback,
        JSON.stringify(value),
      );
    }
    assert.deepEqual(normalizeReservationListSettings(null), DEFAULT_RESERVATION_LIST_SETTINGS);
  });

  test("a layout naming only hidden columns still shows the ones it leaves out", () => {
    const settings = normalizeReservationListSettings({
      columns: [{ id: "number", visible: false }],
    });
    assert.equal(settings.columns.find((column) => column.id === "number")?.visible, false);
    assert.ok(shown(settings).includes("customer"));
  });
});

describe("isSameReservationListSettings", () => {
  test("compares the order and the visibility", () => {
    const copy = normalizeReservationListSettings(DEFAULT_RESERVATION_LIST_SETTINGS);
    assert.equal(isSameReservationListSettings(copy, DEFAULT_RESERVATION_LIST_SETTINGS), true);
    const [first, second, ...rest] = copy.columns;
    assert.ok(first && second);
    assert.equal(
      isSameReservationListSettings({ columns: [second, first, ...rest] }, copy),
      false,
      "another order",
    );
    assert.equal(
      isSameReservationListSettings(
        { columns: [{ ...first, visible: false }, second, ...rest] },
        copy,
      ),
      false,
      "another visibility",
    );
  });
});

describe("reservationListSettingsSchema", () => {
  test("takes a full or a partial layout of known columns", () => {
    assert.equal(
      reservationListSettingsSchema.safeParse(DEFAULT_RESERVATION_LIST_SETTINGS).success,
      true,
    );
    assert.equal(
      reservationListSettingsSchema.safeParse({ columns: [{ id: "amount", visible: true }] })
        .success,
      true,
    );
  });

  test("refuses an unknown column, a repeat, extra keys, an empty list and a layout that shows nothing", () => {
    for (const value of [
      { columns: [{ id: "deposit", visible: true }] },
      {
        columns: [
          { id: "number", visible: true },
          { id: "number", visible: false },
        ],
      },
      { columns: [{ id: "number", visible: true, width: 100 }] },
      { columns: [{ id: "number", visible: true }], sort: "amount" },
      { columns: [{ id: "number" }] },
      { columns: [] },
      { columns: RESERVATION_LIST_COLUMNS.map((id) => ({ id, visible: false })) },
    ]) {
      assert.equal(
        reservationListSettingsSchema.safeParse(value).success,
        false,
        JSON.stringify(value),
      );
    }
  });
});

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { RESERVATION_SORTS } from "@louez/api/contracts/reservations";
import { RESERVATION_LIST_COLUMNS, type ReservationListSettings } from "@louez/types";
import { DEFAULT_RESERVATION_LIST_SETTINGS } from "@louez/validations";

import { RESERVATION_ACTIONS_COLUMN, reservationTableColumns } from "./reservations-table-columns";
import {
  isOnlyVisibleColumn,
  moveColumn,
  readReservationTableLayout,
  reservationTableLayoutKey,
  setColumnVisible,
  toColumnOrder,
  toColumnVisibility,
} from "./util.reservation-table-layout";

const storeDefault: ReservationListSettings = {
  columns: [
    { id: "customer", visible: true },
    { id: "number", visible: true },
    { id: "status", visible: true },
    { id: "startDate", visible: true },
    { id: "endDate", visible: false },
    { id: "amount", visible: true },
    { id: "paymentStatus", visible: true },
    { id: "items", visible: true },
  ],
};

describe("the reservation table's columns", () => {
  test("are the layout's columns, then the actions, last", () => {
    assert.deepEqual(
      reservationTableColumns.map((column) => column.id),
      [...RESERVATION_LIST_COLUMNS, RESERVATION_ACTIONS_COLUMN],
    );
  });

  test("the default order: number, customer, status, start, end, amount, payment, items hidden", () => {
    assert.deepEqual(toColumnOrder(DEFAULT_RESERVATION_LIST_SETTINGS), [
      "number",
      "customer",
      "status",
      "startDate",
      "endDate",
      "amount",
      "paymentStatus",
      "items",
    ]);
    assert.equal(toColumnVisibility(DEFAULT_RESERVATION_LIST_SETTINGS).items, false);
  });

  test("every column but the items sorts on the server", () => {
    assert.deepEqual(
      RESERVATION_LIST_COLUMNS.filter((column) => column !== "items"),
      [...RESERVATION_SORTS],
    );
  });
});

describe("readReservationTableLayout", () => {
  test("nothing kept, or nothing readable, is the store's default", () => {
    assert.equal(readReservationTableLayout(null, storeDefault), storeDefault);
    assert.equal(readReservationTableLayout("{not json", storeDefault), storeDefault);
    assert.equal(readReservationTableLayout('"columns"', storeDefault), storeDefault);
    assert.equal(readReservationTableLayout('{"columns":[]}', storeDefault), storeDefault);
  });

  test("a layout that would show nothing is the store's default", () => {
    const allHidden = JSON.stringify({
      columns: RESERVATION_LIST_COLUMNS.map((id) => ({ id, visible: false })),
    });
    assert.equal(readReservationTableLayout(allHidden, storeDefault), storeDefault);
  });

  test("a kept layout reads back, cleaned and completed", () => {
    const kept = JSON.stringify({
      columns: [
        { id: "amount", visible: true },
        { id: "gone", visible: true },
        { id: "amount", visible: false },
        { id: "status", visible: "yes" },
        { id: "items", visible: true },
      ],
    });
    const layout = readReservationTableLayout(kept, storeDefault);
    assert.deepEqual(toColumnOrder(layout).slice(0, 2), ["amount", "items"]);
    assert.equal(layout.columns.length, RESERVATION_LIST_COLUMNS.length);
    assert.equal(toColumnVisibility(layout).amount, true);
    assert.equal(toColumnVisibility(layout).items, true);
  });

  test("each member keeps their own layout of each store", () => {
    assert.notEqual(
      reservationTableLayoutKey("user-1", "store-1"),
      reservationTableLayoutKey("user-2", "store-1"),
    );
    assert.notEqual(
      reservationTableLayoutKey("user-1", "store-1"),
      reservationTableLayoutKey("user-1", "store-2"),
    );
  });
});

describe("setColumnVisible", () => {
  test("shows and hides a column", () => {
    const hidden = setColumnVisible(storeDefault, "customer", false);
    assert.equal(toColumnVisibility(hidden).customer, false);
    assert.equal(toColumnVisibility(setColumnVisible(hidden, "customer", true)).customer, true);
  });

  test("never hides the last column shown", () => {
    const one: ReservationListSettings = {
      columns: RESERVATION_LIST_COLUMNS.map((id) => ({ id, visible: id === "status" })),
    };
    assert.equal(isOnlyVisibleColumn(one, "status"), true);
    assert.equal(isOnlyVisibleColumn(storeDefault, "status"), false);
    assert.equal(setColumnVisible(one, "status", false), one);
  });
});

describe("moveColumn", () => {
  test("moves a column one place, the others keeping their order", () => {
    assert.deepEqual(toColumnOrder(moveColumn(storeDefault, "number", -1)).slice(0, 3), [
      "number",
      "customer",
      "status",
    ]);
    assert.deepEqual(toColumnOrder(moveColumn(storeDefault, "number", 1)).slice(0, 3), [
      "customer",
      "status",
      "number",
    ]);
  });

  test("a column keeps its visibility as it moves", () => {
    const moved = moveColumn(storeDefault, "endDate", -1);
    assert.deepEqual(moved.columns[3], { id: "endDate", visible: false });
  });

  test("at an end, nothing moves", () => {
    assert.equal(moveColumn(storeDefault, "customer", -1), storeDefault);
    assert.equal(moveColumn(storeDefault, "items", 1), storeDefault);
  });
});

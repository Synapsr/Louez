import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import type { ReservationListSettings } from "@louez/types";
import { DEFAULT_RESERVATION_LIST_SETTINGS } from "@louez/validations";

import { useReservationTableLayout } from "./use-reservation-table-layout";
import { reservationTableLayoutKey, setColumnVisible } from "./util.reservation-table-layout";

// A member's layout of the reservation table against the store's default:
// one saved from the page gives way to the server's next reading, and a
// layout changed while it was saved stays the member's.

const USER = "user_1";
const STORE = "store_1";
const KEY = reservationTableLayoutKey(USER, STORE);

const LOUEZ = DEFAULT_RESERVATION_LIST_SETTINGS;
const NO_AMOUNT = setColumnVisible(LOUEZ, "amount", false);
const NO_STATUS = setColumnVisible(LOUEZ, "status", false);
const WITH_ITEMS = setColumnVisible(LOUEZ, "items", true);

type Layout = ReturnType<typeof useReservationTableLayout>;
type Props = Parameters<typeof useReservationTableLayout>[0];

let current: Layout | null = null;
const Probe = (props: Props) => {
  current = useReservationTableLayout(props);
  return null;
};

let root: Root | null = null;
const render = (props: Props) => {
  act(() => {
    root ??= createRoot(document.body.appendChild(document.createElement("div")));
    root.render(<Probe {...props} />);
  });
};
const hook = (): Layout => {
  assert.ok(current, "the hook rendered");
  return current;
};
const run = (action: (layout: Layout) => void) => act(() => action(hook()));
const kept = (): ReservationListSettings | null => {
  const raw = window.localStorage.getItem(KEY);
  return raw === null ? null : JSON.parse(raw);
};

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  current = null;
  window.localStorage.clear();
});

test("a default saved from the page gives way to the server's next one, which the reset brings back", () => {
  render({ userId: USER, storeId: STORE, storeDefault: LOUEZ });
  run((layout) => layout.setLayout(NO_AMOUNT));
  run((layout) => layout.adoptStoreDefault(NO_AMOUNT));
  assert.deepEqual(hook().storeDefault, NO_AMOUNT);
  assert.equal(hook().isOwnLayout, false);
  assert.equal(kept(), null);

  // The server still reads the default the save replaced: the saved one stands.
  render({ userId: USER, storeId: STORE, storeDefault: LOUEZ });
  assert.deepEqual(hook().layout, NO_AMOUNT);

  // Then another default, saved meanwhile elsewhere: the table follows it.
  render({ userId: USER, storeId: STORE, storeDefault: NO_STATUS });
  assert.deepEqual(hook().storeDefault, NO_STATUS);
  assert.deepEqual(hook().layout, NO_STATUS);
  run((layout) => layout.setLayout(WITH_ITEMS));
  run((layout) => layout.resetLayout());
  assert.deepEqual(hook().layout, NO_STATUS);
  assert.equal(kept(), null);
});

test("a default saved for one store is never another store's", () => {
  render({ userId: USER, storeId: STORE, storeDefault: LOUEZ });
  run((layout) => layout.setLayout(NO_AMOUNT));
  run((layout) => layout.adoptStoreDefault(NO_AMOUNT));

  render({ userId: USER, storeId: "store_2", storeDefault: LOUEZ });
  assert.deepEqual(hook().storeDefault, LOUEZ);
  assert.deepEqual(hook().layout, LOUEZ);
});

test("a layout changed while its save as the default runs stays the member's", () => {
  render({ userId: USER, storeId: STORE, storeDefault: LOUEZ });
  run((layout) => layout.setLayout(NO_AMOUNT));
  // Saved as the default; before the answer comes, the member hides another column.
  run((layout) => layout.setLayout(NO_STATUS));
  run((layout) => layout.adoptStoreDefault(NO_AMOUNT));
  assert.deepEqual(hook().storeDefault, NO_AMOUNT);
  assert.deepEqual(hook().layout, NO_STATUS);
  assert.equal(hook().isOwnLayout, true);
  assert.deepEqual(kept(), NO_STATUS);
});

test("a layout set back to the default while it was saved follows the new default", () => {
  render({ userId: USER, storeId: STORE, storeDefault: LOUEZ });
  run((layout) => layout.setLayout(NO_AMOUNT));
  run((layout) => layout.resetLayout());
  run((layout) => layout.adoptStoreDefault(NO_AMOUNT));
  assert.deepEqual(hook().layout, NO_AMOUNT);
  assert.equal(hook().isOwnLayout, false);
  assert.equal(kept(), null);
});

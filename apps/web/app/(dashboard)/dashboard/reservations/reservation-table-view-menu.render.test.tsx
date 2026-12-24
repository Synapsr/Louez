import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import type { ReservationListSettings } from "@louez/types";
import type { MemberRole } from "@louez/utils";
import { DEFAULT_RESERVATION_LIST_SETTINGS } from "@louez/validations";

import { StoreProvider } from "@/contexts/store-context";
import { mount, pressKey } from "@/lib/testing/dom";
import { dragLine } from "@/lib/testing/sortable-drag";
import messages from "@/messages/en.json";

import { ReservationTableViewMenu } from "./reservation-table-view-menu";
import { setColumnVisible, toColumnOrder } from "./util.reservation-table-layout";

// « View » lists the shown columns with a grip, then the hidden ones without;
// a column moves by its grip, dragged (a real dnd-kit drag) or with ↑ / ↓,
// and its new place is announced. The reset and the save as the store's
// default share one line, each with its whole action in its title.

// Shown: number, customer, status, startDate, endDate, paymentStatus (amount and items hidden)
const START = setColumnVisible(DEFAULT_RESERVATION_LIST_SETTINGS, "amount", false);

let changes: ReservationListSettings[] = [];
const Menu = ({ initial }: { initial: ReservationListSettings }) => {
  const [layout, setLayout] = useState(initial);
  return (
    <ReservationTableViewMenu
      layout={layout}
      isOwnLayout
      onChange={(next) => {
        changes.push(next);
        setLayout(next);
      }}
      onReset={() => {}}
      onSavedAsDefault={() => {}}
    />
  );
};

let unmount: (() => void) | null = null;
const open = (role: MemberRole = "owner") => {
  const view = mount(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={messages} timeZone="Europe/Paris">
        <StoreProvider role={role} storeId="store" currency="EUR" storeSlug="shop" storeName="Shop">
          <Menu initial={START} />
        </StoreProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  const trigger = [...view.container.querySelectorAll("button")].find(
    (button) => button.textContent === "View",
  );
  assert.ok(trigger, "the View button");
  act(() => trigger.click());
};

afterEach(() => {
  unmount?.();
  unmount = null;
  changes = [];
  document.body.innerHTML = "";
});

const lines = () =>
  [...document.querySelectorAll<HTMLLIElement>("li[data-column]")].map((line) => ({
    id: line.dataset.column,
    grip: line.querySelector<HTMLButtonElement>("[data-grip]"),
  }));
const grip = (id: string) => {
  const found = lines().find((line) => line.id === id)?.grip;
  assert.ok(found, `the grip of ${id}`);
  return found;
};
const announced = () => document.querySelector("[aria-live]")?.textContent;
const lastChange = () => {
  const last = changes.at(-1);
  assert.ok(last, "a change");
  return last;
};

test("the shown columns come first, each with a grip; the hidden ones last, without; no arrows", () => {
  open();
  assert.deepEqual(
    lines().map((line) => [line.id, Boolean(line.grip)]),
    [
      ["number", true],
      ["customer", true],
      ["status", true],
      ["startDate", true],
      ["endDate", true],
      ["paymentStatus", true],
      ["amount", false],
      ["items", false],
    ],
  );
  const gripOfCustomer = grip("customer");
  assert.equal(gripOfCustomer.getAttribute("aria-label"), "Move Customer");
  const hint = document.getElementById(gripOfCustomer.getAttribute("aria-describedby") ?? "");
  assert.equal(hint?.textContent, messages.dashboard.reservations.table.moveHint);
  assert.equal(
    document.querySelectorAll('[aria-label^="Move "][aria-label$=" up"], [aria-label$=" down"]')
      .length,
    0,
    "the up and down arrows are gone",
  );
});

test("↑ / ↓ on a grip moves its column among the shown ones, announced, the focus kept", () => {
  open();
  pressKey(grip("startDate"), "ArrowDown");
  // Past endDate, never among the hidden ones: amount keeps its place
  assert.deepEqual(toColumnOrder(lastChange()), [
    "number",
    "customer",
    "status",
    "endDate",
    "startDate",
    "amount",
    "paymentStatus",
    "items",
  ]);
  assert.equal(announced(), "Start: position 5 of 6");
  assert.equal(document.activeElement, grip("startDate"));

  pressKey(grip("number"), "ArrowUp");
  assert.equal(changes.length, 1, "the first column goes no higher");
  pressKey(grip("paymentStatus"), "ArrowDown");
  assert.equal(changes.length, 1, "the last shown column goes no lower than the hidden ones");
});

test("a column dropped by its grip lands where it was dropped; a cancelled drag moves nothing", async () => {
  open();
  const start = lines().map((line) => line.id);
  await dragLine(grip("number"), { over: 3, end: "cancel" });
  assert.equal(changes.length, 0);
  assert.deepEqual(
    lines().map((line) => line.id),
    start,
  );

  await dragLine(grip("number"), { over: 3, end: "drop" });
  assert.equal(changes.length, 1);
  assert.deepEqual(toColumnOrder(lastChange()).slice(0, 4), [
    "customer",
    "status",
    "startDate",
    "number",
  ]);
  assert.equal(announced(), "Number: position 4 of 6");
  assert.deepEqual(
    lines().map((line) => line.id),
    ["customer", "status", "startDate", "number", "endDate", "paymentStatus", "amount", "items"],
  );
});

const footer = () => {
  const reset = [...document.querySelectorAll("button")].find((b) => b.textContent === "Reset");
  assert.ok(reset, "the reset button");
  return {
    reset,
    save: [...document.querySelectorAll("button")].find((b) => b.textContent === "Save default"),
  };
};

test("reset and save as default sit side by side, their whole action in their title", () => {
  open("owner");
  const { reset, save } = footer();
  assert.ok(save, "the save button");
  assert.equal(reset.parentElement, save.parentElement, "one line");
  assert.match(reset.parentElement?.className ?? "", /\bflex\b/);
  assert.doesNotMatch(reset.parentElement?.className ?? "", /flex-col/);
  assert.equal(reset.title, "Reset to company default");
  assert.equal(save.title, "Save as company default");
});

test("a member who does not manage the settings gets the reset alone", () => {
  open("member");
  const { reset, save } = footer();
  assert.equal(save, undefined);
  assert.equal(reset.parentElement?.querySelectorAll("button").length, 1);
});

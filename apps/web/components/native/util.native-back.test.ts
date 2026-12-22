import "@/lib/testing/install-dom";
import assert from "node:assert/strict";
import { test } from "node:test";

import { NATIVE_BACK_LINK_ATTRIBUTE } from "@/lib/native/protocol";

import { backLinkOf, canTraverseHistory } from "./util.native-back";

const ORIGIN = window.location.origin;

const navigationAt = (index: number, length: number) => ({
  currentEntry: { index },
  entries: () => Array.from({ length }),
});

test("with the Navigation API, a step goes where its entries go", () => {
  const history = { length: 5 };
  assert.equal(canTraverseHistory({ history, navigation: navigationAt(1, 2) }, -1), true);
  assert.equal(canTraverseHistory({ history, navigation: navigationAt(0, 2) }, -1), false);
  assert.equal(canTraverseHistory({ history, navigation: navigationAt(0, 2) }, 1), true);
  assert.equal(canTraverseHistory({ history, navigation: navigationAt(1, 2) }, 1), false);
});

test("without it, only a step back with more than one entry counts", () => {
  assert.equal(canTraverseHistory({ history: { length: 2 } }, -1), true);
  assert.equal(canTraverseHistory({ history: { length: 1 } }, -1), false);
  assert.equal(canTraverseHistory({ history: { length: 3 } }, 1), false);
  // A document with no entry of its own yet (index -1): the history length decides.
  assert.equal(
    canTraverseHistory({ history: { length: 2 }, navigation: navigationAt(-1, 0) }, -1),
    true,
  );
});

function link(attributes: Record<string, string>): HTMLAnchorElement {
  const anchor = document.createElement("a");
  for (const [name, value] of Object.entries(attributes)) anchor.setAttribute(name, value);
  const icon = document.createElement("span");
  anchor.append(icon);
  document.body.append(anchor);
  return anchor;
}

test("a plain click on a back link of this site is the page's way back", () => {
  const anchor = link({ href: "/dashboard/customers", [NATIVE_BACK_LINK_ATTRIBUTE]: "" });
  const icon = anchor.firstElementChild;
  assert.equal(backLinkOf(icon, { origin: ORIGIN, modified: false }), anchor);
  assert.equal(backLinkOf(icon, { origin: ORIGIN, modified: true }), null);
  anchor.remove();
});

test("any other link is left to the router", () => {
  const others: Record<string, string>[] = [
    { href: "/dashboard/customers" },
    { href: "https://louez.io/aide", [NATIVE_BACK_LINK_ATTRIBUTE]: "" },
    { href: "/dashboard/customers", target: "_blank", [NATIVE_BACK_LINK_ATTRIBUTE]: "" },
    { href: "/api/export/customers", download: "", [NATIVE_BACK_LINK_ATTRIBUTE]: "" },
  ];
  for (const attributes of others) {
    const anchor = link(attributes);
    assert.equal(backLinkOf(anchor, { origin: ORIGIN, modified: false }), null, anchor.outerHTML);
    anchor.remove();
  }
  assert.equal(backLinkOf(null, { origin: ORIGIN, modified: false }), null);
});

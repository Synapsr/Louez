import "@/lib/testing/install-dom";
import assert from "node:assert/strict";
import { test } from "node:test";

import { pageMotion, tapIntent } from "./util.native-page-motion";

const tapTo = (to: string) => ({ kind: "tap", to, quiet: false }) as const;
const ORIGIN = "https://shop.test";

test("a tapped link deeper pushes, a link up to a parent pops", () => {
  const platform = "ios";
  assert.equal(
    pageMotion({
      from: "/dashboard/reservations",
      to: "/dashboard/reservations/r1",
      intent: tapTo("/dashboard/reservations/r1"),
      platform,
    }),
    "push",
  );
  assert.equal(
    pageMotion({
      from: "/dashboard/reservations/r1",
      to: "/dashboard/reservations",
      intent: tapTo("/dashboard/reservations"),
      platform,
    }),
    "pop",
  );
  assert.equal(
    pageMotion({
      from: "/dashboard/reservations/r1",
      to: "/dashboard/reservations/r2",
      intent: tapTo("/dashboard/reservations/r2"),
      platform,
    }),
    "push",
  );
});

test("nothing moves without a page change or a user's step", () => {
  const to = "/dashboard/products";
  assert.equal(pageMotion({ from: to, to, intent: tapTo(to), platform: "android" }), null);
  assert.equal(pageMotion({ from: null, to, intent: tapTo(to), platform: "android" }), null);
  assert.equal(pageMotion({ from: "/dashboard", to, intent: null, platform: "android" }), null);
  assert.equal(
    pageMotion({
      from: "/dashboard/settings/store",
      to: "/dashboard/settings/payments",
      intent: { kind: "tap", to: "/dashboard/settings/payments", quiet: true },
      platform: "ios",
    }),
    null,
  );
});

test("a redirect after a tap elsewhere never moves: the page must be the link's", () => {
  // A tap on a link to the reservation, then the editor's own redirect.
  assert.equal(
    pageMotion({
      from: "/dashboard/reservations/r1/edit",
      to: "/dashboard/reservations/r1",
      intent: tapTo("/dashboard/reservations/r1/edit/items"),
      platform: "android",
    }),
    null,
  );
  // A link that the server redirects to another page.
  assert.equal(
    pageMotion({
      from: "/dashboard",
      to: "/login",
      intent: tapTo("/dashboard/products"),
      platform: "ios",
    }),
    null,
  );
});

test("a history step returns, except an iOS edge swipe that slid the page already", () => {
  const from = "/dashboard/reservations/r1";
  const to = "/dashboard/reservations";
  const swipe = { kind: "history", to, explicit: false } as const;
  const backButton = { kind: "history", to, explicit: true } as const;
  assert.equal(pageMotion({ from, to, intent: swipe, platform: "android" }), "return");
  assert.equal(pageMotion({ from, to, intent: backButton, platform: "android" }), "return");
  assert.equal(pageMotion({ from, to, intent: swipe, platform: "ios" }), null);
  assert.equal(pageMotion({ from, to, intent: backButton, platform: "ios" }), "return");
  // A history step that the router then sent elsewhere.
  assert.equal(
    pageMotion({ from, to: "/dashboard", intent: backButton, platform: "android" }),
    null,
  );
});

test("only a plain click on an in-app link is a tap that navigates", () => {
  document.body.innerHTML = `
    <div role="tablist"><a id="tab" href="/dashboard/settings/store">A</a></div>
    <a id="row" href="/dashboard/products/p1?tab=stock"><span id="row-text">Row</span></a>
    <a id="outside" href="https://example.com/help">Help</a>
    <a id="new-tab" href="/dashboard/products" target="_blank">Open</a>
    <a id="file" href="/api/invoices/1.pdf" download>Invoice</a>
    <a id="script" href="javascript:history.back()">Back</a>
    <input id="search" />
    <button id="close">Close</button>`;
  const at = (id: string) => document.getElementById(id);
  const plain = { origin: ORIGIN, modified: false };
  assert.deepEqual(tapIntent(at("row-text"), plain), {
    kind: "tap",
    to: "/dashboard/products/p1",
    quiet: false,
  });
  assert.deepEqual(tapIntent(at("tab"), plain), {
    kind: "tap",
    to: "/dashboard/settings/store",
    quiet: true,
  });
  assert.equal(tapIntent(at("row"), { origin: ORIGIN, modified: true }), null);
  for (const id of ["outside", "new-tab", "file", "script", "search", "close"]) {
    assert.equal(tapIntent(at(id), plain), null, id);
  }
  assert.equal(tapIntent(null, plain), null);
});

test("a relative link goes where the browser takes it, from the page's own URL", () => {
  window.history.replaceState(null, "", "/dashboard/products/p1/edit");
  try {
    document.body.innerHTML = `
      <a id="sibling" href="pricing">Pricing</a>
      <a id="parent" href="../">Bike</a>
      <a id="query" href="?tab=stock">Stock</a>`;
    const to = (id: string) =>
      tapIntent(document.getElementById(id), { origin: ORIGIN, modified: false })?.to;
    assert.equal(to("sibling"), "/dashboard/products/p1/pricing");
    assert.equal(to("parent"), "/dashboard/products");
    assert.equal(to("query"), "/dashboard/products/p1/edit");
  } finally {
    window.history.replaceState(null, "", "/");
  }
});

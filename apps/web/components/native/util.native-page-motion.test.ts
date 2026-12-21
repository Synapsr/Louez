import "@/lib/testing/install-dom";
import assert from "node:assert/strict";
import { test } from "node:test";

import { pageMotion, tapIntent } from "./util.native-page-motion";

const tap = { kind: "tap", quiet: false } as const;

test("a tap deeper pushes, a tap up to a parent pops", () => {
  const base = { intent: tap, platform: "ios" } as const;
  assert.equal(
    pageMotion({ ...base, from: "/dashboard/reservations", to: "/dashboard/reservations/r1" }),
    "push",
  );
  assert.equal(
    pageMotion({ ...base, from: "/dashboard/reservations/r1", to: "/dashboard/reservations" }),
    "pop",
  );
  assert.equal(
    pageMotion({ ...base, from: "/dashboard/reservations/r1", to: "/dashboard/reservations/r2" }),
    "push",
  );
});

test("nothing moves without a page change or a user's step", () => {
  assert.equal(
    pageMotion({
      from: "/dashboard/products",
      to: "/dashboard/products",
      intent: tap,
      platform: "android",
    }),
    null,
  );
  assert.equal(
    pageMotion({ from: null, to: "/dashboard/products", intent: tap, platform: "android" }),
    null,
  );
  assert.equal(
    pageMotion({
      from: "/dashboard",
      to: "/dashboard/products",
      intent: null,
      platform: "android",
    }),
    null,
  );
  assert.equal(
    pageMotion({
      from: "/dashboard/settings/store",
      to: "/dashboard/settings/payments",
      intent: { kind: "tap", quiet: true },
      platform: "ios",
    }),
    null,
  );
});

test("a history step pops, except an iOS edge swipe that slid the page already", () => {
  const from = "/dashboard/reservations/r1";
  const to = "/dashboard/reservations";
  const swipe = { kind: "history", afterTap: false } as const;
  const backButton = { kind: "history", afterTap: true } as const;
  assert.equal(pageMotion({ from, to, intent: swipe, platform: "android" }), "pop");
  assert.equal(pageMotion({ from, to, intent: swipe, platform: "ios" }), null);
  assert.equal(pageMotion({ from, to, intent: backButton, platform: "ios" }), "pop");
});

test("a tap on a tab strip or a segmented control is quiet", () => {
  document.body.innerHTML = `
    <div role="tablist"><a id="tab" href="/a">A</a></div>
    <div data-slot="segmented-control"><label id="segment">B</label></div>
    <a id="row" href="/dashboard/products/p1">Row</a>`;
  assert.deepEqual(tapIntent(document.getElementById("tab")), { kind: "tap", quiet: true });
  assert.deepEqual(tapIntent(document.getElementById("segment")), { kind: "tap", quiet: true });
  assert.deepEqual(tapIntent(document.getElementById("row")), { kind: "tap", quiet: false });
  assert.deepEqual(tapIntent(null), { kind: "tap", quiet: false });
});

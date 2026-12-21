import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { useNativePageHeader } from "./use-native-page-header";

// A page without the dashboard's header keeps its room under the status bar
// (app/styles/native-app.css), even with the dashboard kept hidden behind
// it; a page whose header shows, even late, never takes that room twice.

const Probe = () => {
  useNativePageHeader();
  return null;
};

let root: Root | null = null;

const mount = () => {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<Probe />));
};

/** The mutation observers have run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const hiddenMark = () => document.documentElement.hasAttribute("data-native-header-hidden");

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

test("the dashboard: its header shows, no mark", () => {
  document.body.innerHTML = `<main><header data-dashboard-header></header><div data-dashboard-content></div></main>`;
  mount();
  assert.equal(hiddenMark(), false);
});

test("a page loaded on its own without the header: no mark, the style reads the document", () => {
  document.body.innerHTML = `<div id="privacy"></div>`;
  mount();
  assert.equal(hiddenMark(), false);
});

test("/privacy reached from the dashboard, kept hidden behind it: marked, and no more once back", async () => {
  document.body.innerHTML = `<div id="dashboard"><main><header data-dashboard-header></header></main></div>`;
  mount();
  const dashboard = document.getElementById("dashboard");
  assert.ok(dashboard);
  assert.equal(hiddenMark(), false);
  // As Cache Components keep it: the dashboard in a hidden Activity boundary.
  dashboard.setAttribute("style", "display: none !important");
  const privacy = document.createElement("div");
  document.body.append(privacy);
  await settle();
  assert.equal(hiddenMark(), true, "the page that shows has no header");
  // Back on the dashboard: Activity shows it again, the page goes.
  dashboard.removeAttribute("style");
  privacy.setAttribute("style", "display: none !important");
  await settle();
  assert.equal(hiddenMark(), false);
});

test("right after sign-in, the header streams in after the bridge read the page: the mark goes", async () => {
  // The server streamed the dashboard; React keeps it in a hidden boundary
  // until it reveals it, after the bridge hydrated.
  document.body.innerHTML = `<div id="B:0"></div><div hidden id="S:0"><main><header data-dashboard-header></header></main></div>`;
  mount();
  assert.equal(hiddenMark(), true, "nothing of the dashboard shows yet");
  // React's reveal: the boundary's content moves in, its hidden box goes.
  const streamed = document.getElementById("S:0");
  const slot = document.getElementById("B:0");
  assert.ok(streamed && slot);
  while (streamed.firstChild) slot.before(streamed.firstChild);
  streamed.remove();
  slot.remove();
  await settle();
  assert.equal(hiddenMark(), false, "the header shows: it takes the status bar, the body none");
});

test("the header removed or added later is followed, other changes are let by", async () => {
  document.body.innerHTML = `<div id="kept" style="display: none !important"><header data-dashboard-header></header></div><div id="page"></div>`;
  mount();
  assert.equal(hiddenMark(), true);
  // The hidden dashboard leaves the document: nothing hides a header any more.
  document.getElementById("kept")?.remove();
  await settle();
  assert.equal(hiddenMark(), false);
  // A change away from any header leaves the mark as it is.
  document.documentElement.setAttribute("data-native-header-hidden", "");
  document.getElementById("page")?.setAttribute("class", "busy");
  await settle();
  assert.equal(hiddenMark(), true, "not read again");
  // The dashboard mounts, its header shown.
  document
    .getElementById("page")
    ?.insertAdjacentHTML("beforeend", "<header data-dashboard-header></header>");
  await settle();
  assert.equal(hiddenMark(), false);
});

test("the mark goes with the bridge, and is no longer followed", async () => {
  document.body.innerHTML = `<div id="kept" style="display: none !important"><header data-dashboard-header></header></div>`;
  mount();
  assert.equal(hiddenMark(), true);
  act(() => root?.unmount());
  root = null;
  assert.equal(hiddenMark(), false);
  document.getElementById("kept")?.setAttribute("style", "");
  document.documentElement.setAttribute("data-native-header-hidden", "");
  document.getElementById("kept")?.setAttribute("style", "display: none !important");
  await settle();
  assert.equal(hiddenMark(), true, "the hook stopped observing");
  document.documentElement.removeAttribute("data-native-header-hidden");
});

import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

// A page without the dashboard's header keeps its room under the status bar
// (app/styles/native-app.css), even with the dashboard kept hidden behind it.

let pathname = "/dashboard";
mock.module("next/navigation", { namedExports: { usePathname: () => pathname } });

let useNativePageHeader: typeof import("./use-native-page-header").useNativePageHeader;

before(async () => {
  ({ useNativePageHeader } = await import("./use-native-page-header"));
});

const Probe = (_props: { at: string }) => {
  useNativePageHeader();
  return null;
};

let root: Root | null = null;

/** The router commits `path`. */
const commit = (path: string) => {
  pathname = path;
  act(() => root?.render(<Probe at={path} />));
};

const mount = (path: string) => {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  commit(path);
};

const hiddenMark = () => document.documentElement.hasAttribute("data-native-header-hidden");

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

test("the dashboard: its header shows, no mark", () => {
  document.body.innerHTML = `<main><header data-dashboard-header></header><div data-dashboard-content></div></main>`;
  mount("/dashboard");
  assert.equal(hiddenMark(), false);
});

test("a page loaded on its own without the header: no mark, the style reads the document", () => {
  document.body.innerHTML = `<div id="privacy"></div>`;
  mount("/privacy");
  assert.equal(hiddenMark(), false);
});

test("/privacy reached from the dashboard, kept hidden behind it: marked, and no more once back", () => {
  document.body.innerHTML = `<div id="dashboard"><main><header data-dashboard-header></header></main></div>`;
  mount("/dashboard");
  const dashboard = document.getElementById("dashboard");
  assert.ok(dashboard);
  // As Cache Components keep it: the dashboard in a hidden Activity boundary.
  dashboard.setAttribute("style", "display: none !important");
  const privacy = document.createElement("div");
  document.body.append(privacy);
  commit("/privacy");
  assert.equal(hiddenMark(), true, "the page that shows has no header");
  // Back on the dashboard: Activity shows it again, the page goes.
  dashboard.removeAttribute("style");
  privacy.setAttribute("style", "display: none !important");
  commit("/dashboard");
  assert.equal(hiddenMark(), false);
});

test("the mark goes with the bridge", () => {
  document.body.innerHTML = `<div style="display: none !important"><header data-dashboard-header></header></div>`;
  mount("/privacy");
  assert.equal(hiddenMark(), true);
  act(() => root?.unmount());
  root = null;
  assert.equal(hiddenMark(), false);
});

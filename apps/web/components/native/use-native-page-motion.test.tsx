import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import type { NativePlatform } from "@/lib/native/protocol";

// The page motion only listens: a click or a history step reaches the router
// and every other listener (nuqs, the browser's scroll restoration) at once,
// as it came, and the motion follows the page the router commits.

// A browser's globals, which a listener may read as they are.
Object.assign(globalThis, {
  location: window.location,
  PopStateEvent: window.PopStateEvent,
  HTMLAnchorElement: window.HTMLAnchorElement,
});

let pathname = "/dashboard";
const routerPush = mock.fn((_href: string) => {});
const router = { push: routerPush, back: () => {}, replace: () => {} };
mock.module("next/navigation", {
  namedExports: { usePathname: () => pathname, useRouter: () => router },
});
mock.module("next-intl", { namedExports: { useTranslations: () => (key: string) => key } });

let useNativePageMotion: typeof import("./use-native-page-motion").useNativePageMotion;
let useLeaveGuard: typeof import("@/hooks/use-leave-guard").useLeaveGuard;

before(async () => {
  ({ useNativePageMotion } = await import("./use-native-page-motion"));
  ({ useLeaveGuard } = await import("@/hooks/use-leave-guard"));
});

type MotionState = ReturnType<typeof useNativePageMotion>;
const states: MotionState[] = [];

/** A form with unsaved changes, its breadcrumb up to the list (hooks/use-leave-guard.tsx). */
const DirtyForm = () => {
  const { dialog } = useLeaveGuard(true);
  return (
    <>
      <a id="breadcrumb" href="/dashboard/products">
        Products
      </a>
      {dialog}
    </>
  );
};

const Probe = ({
  platform,
  guarded,
}: {
  platform: NativePlatform;
  at: string;
  guarded?: boolean;
}) => {
  states.push(useNativePageMotion(platform));
  return guarded ? <DirtyForm /> : null;
};

let root: Root | null = null;
let platform: NativePlatform = "android";
const historyBack = window.history.back;

let guarded = false;

/** The router commits `path`. */
const commit = (path: string) => {
  pathname = path;
  act(() => root?.render(<Probe platform={platform} at={path} guarded={guarded} />));
};

const mount = (path: string, on: NativePlatform, options: { guarded?: boolean } = {}) => {
  platform = on;
  guarded = options.guarded ?? false;
  window.history.replaceState(null, "", path);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  commit(path);
};

/** A step in the history to `path`, as the WebView dispatches it. */
const popTo = (path: string) => {
  window.history.replaceState(null, "", path);
  const event = new window.PopStateEvent("popstate", { state: null });
  const stopped: string[] = [];
  for (const method of ["stopPropagation", "stopImmediatePropagation", "preventDefault"] as const) {
    const own = event[method].bind(event);
    event[method] = () => {
      stopped.push(method);
      own();
    };
  }
  window.dispatchEvent(event as unknown as Event);
  return { event, stopped };
};

/** A finger's tap on `element`. */
const tapOn = (element: Element) => {
  const event = new window.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  Object.defineProperty(event, "isTrusted", { value: true });
  act(() => {
    element.dispatchEvent(event);
  });
};

/** The button of the open dialog that reads `label`. */
const dialogButton = (label: string): Element => {
  const button = [...document.querySelectorAll("button")].find(
    (item) => item.textContent === label,
  );
  assert.ok(button, `the ${label} button`);
  return button;
};

/** The Navigation API of a WebView that has it, at entry `index` of `length`. */
const withHistoryEntries = (index: number, length: number) => {
  Object.assign(window, {
    navigation: { currentEntry: { index }, entries: () => Array.from({ length }) },
  });
};

/** The element `#id` of the page. */
const byId = (id: string): Element => {
  const element = document.getElementById(id);
  assert.ok(element, `#${id}`);
  return element;
};

const motionAttribute = () => document.documentElement.getAttribute("data-native-page-motion");
const lastState = () => states.at(-1);

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout"] });
  states.length = 0;
  routerPush.mock.resetCalls();
  // The test's history steps itself: `back()` records the call only.
  window.history.back = mock.fn(() => {});
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  mock.timers.reset();
  window.history.back = historyBack;
  Reflect.deleteProperty(window, "navigation");
  document.body.innerHTML = "";
});

test("a history step reaches every listener once, never stopped nor held", () => {
  const startViewTransition = mock.fn((update: () => void) => update());
  Object.assign(document, { startViewTransition });
  try {
    mount("/dashboard/reservations/r1", "android");
    const delivered: Event[] = [];
    const listener = (event: Event) => delivered.push(event);
    window.addEventListener("popstate", listener);
    const { event, stopped } = popTo("/dashboard/reservations");
    // The router's listener (registered after the hook's) gets it at once.
    assert.deepEqual(delivered, [event]);
    assert.deepEqual(stopped, []);
    assert.equal(event.defaultPrevented, false);
    mock.timers.tick(2000);
    assert.equal(delivered.length, 1, "no copy is dispatched later");
    assert.equal(startViewTransition.mock.callCount(), 0);
    window.removeEventListener("popstate", listener);
  } finally {
    Reflect.deleteProperty(document, "startViewTransition");
  }
});

test("Android's Back returns to the page the router committed, by a CSS animation", () => {
  mount("/dashboard/reservations/r1", "android");
  popTo("/dashboard/reservations");
  commit("/dashboard/reservations");
  assert.equal(lastState(), "return");
  assert.equal(motionAttribute(), "return");
  assert.equal(document.documentElement.style.getPropertyValue("view-transition-name"), "");
  mock.timers.tick(700);
  assert.equal(motionAttribute(), null);
});

test("an iOS edge swipe plays nothing; an in-page back button returns", () => {
  mount("/dashboard/reservations/r1", "ios");
  popTo("/dashboard/reservations");
  commit("/dashboard/reservations");
  assert.equal(lastState(), null, "the WebView slid the page already");
  assert.equal(motionAttribute(), null);

  commit("/dashboard/reservations/r2");
  withHistoryEntries(1, 2);
  // The page's back button: router.back() calls history.back().
  window.history.back();
  popTo("/dashboard/reservations");
  commit("/dashboard/reservations");
  assert.equal(lastState(), "return");
  assert.equal(motionAttribute(), "return");
});

test("a step forward at the end of the history is no step: a later edge swipe plays nothing", () => {
  mount("/dashboard/reservations/r1", "ios");
  // The last entry: forward() goes nowhere, and no popstate follows.
  withHistoryEntries(1, 2);
  window.history.forward();
  // Then the edge swipe back.
  popTo("/dashboard/reservations");
  commit("/dashboard/reservations");
  assert.equal(lastState(), null, "played once, by the WebView");
});

test("without the Navigation API, a step forward is never the page's: a swipe back after it plays nothing", () => {
  mount("/dashboard/reservations/r1", "ios");
  // A WebView with no Navigation API (iOS before 26) cannot tell the newest
  // entry from the others: forward() may go nowhere.
  window.history.pushState(null, "", "/dashboard/reservations/r1");
  assert.ok(window.history.length > 1);
  window.history.forward();
  popTo("/dashboard/reservations");
  commit("/dashboard/reservations");
  assert.equal(lastState(), null, "played once, by the WebView");
});

test("a step back the page asked for is forgotten once the app's pages unmount", () => {
  mount("/dashboard/reservations/r1", "ios");
  withHistoryEntries(1, 2);
  window.history.back();
  act(() => root?.unmount());
  mount("/dashboard/reservations/r1", "ios");
  popTo("/dashboard/reservations");
  commit("/dashboard/reservations");
  assert.equal(lastState(), null);
});

test("a tap on an in-app link slides its page in, live: a tap during the motion lands on it", () => {
  const startViewTransition = mock.fn((update: () => void) => update());
  Object.assign(document, { startViewTransition });
  try {
    mount("/dashboard/products", "ios");
    const list = document.createElement("div");
    list.innerHTML = `<a href="/dashboard/products/p1"><span id="row">Bike</span></a>`;
    document.body.append(list);
    tapOn(byId("row"));
    list.innerHTML = `<button id="edit" type="button">Edit</button>`;
    commit("/dashboard/products/p1");
    assert.equal(lastState(), "push");
    assert.equal(motionAttribute(), "push");
    // No snapshot of the page stands over it while it moves.
    assert.equal(startViewTransition.mock.callCount(), 0);
    assert.equal(document.documentElement.style.getPropertyValue("view-transition-name"), "");
    const edited = mock.fn();
    byId("edit").addEventListener("click", edited);
    mock.timers.tick(220);
    tapOn(byId("edit"));
    assert.equal(edited.mock.callCount(), 1);
    assert.equal(motionAttribute(), "push", "still moving");
  } finally {
    Reflect.deleteProperty(document, "startViewTransition");
  }
});

test("the page that shows moves, not the dashboard the router keeps hidden behind it", () => {
  mount("/dashboard/settings", "ios");
  // As Cache Components keep it: the dashboard mounted, in a hidden Activity boundary.
  const dashboard = document.createElement("div");
  dashboard.innerHTML = `<main><header data-dashboard-header></header>
    <div id="content" data-dashboard-content><a id="privacy-link" href="/privacy">Privacy</a></div></main>`;
  document.body.prepend(dashboard);
  tapOn(byId("privacy-link"));
  dashboard.setAttribute("style", "display: none !important");
  const privacy = document.createElement("div");
  privacy.id = "privacy";
  document.body.append(privacy);
  commit("/privacy");
  assert.equal(motionAttribute(), "push");
  const surface = "data-native-page-surface";
  assert.equal(byId("privacy").hasAttribute(surface), true, "the page that shows moves");
  assert.equal(byId("content").hasAttribute(surface), false);
  assert.equal(dashboard.hasAttribute(surface), false);
  // Its frame, the body, clips it, and the root, so the viewport takes no clip of its own.
  assert.equal(document.body.hasAttribute("data-native-page-frame"), true);
  assert.equal(document.documentElement.hasAttribute("data-native-page-frame"), true);
  mock.timers.tick(700);
  assert.equal(motionAttribute(), null);
  assert.equal(byId("privacy").hasAttribute(surface), false, "the marks go with the motion");
  assert.equal(document.body.hasAttribute("data-native-page-frame"), false);
});

test("on the dashboard, its content moves in its sheet", () => {
  mount("/dashboard/products", "android");
  const frame = document.createElement("div");
  frame.id = "sheet";
  frame.innerHTML = `<header data-dashboard-header></header>
    <div id="content" data-dashboard-content><a id="row" href="/dashboard/products/p1">Bike</a></div>`;
  document.body.append(frame);
  tapOn(byId("row"));
  commit("/dashboard/products/p1");
  assert.equal(byId("content").hasAttribute("data-native-page-surface"), true);
  assert.equal(byId("sheet").hasAttribute("data-native-page-frame"), true);
  assert.equal(document.body.hasAttribute("data-native-page-frame"), false);
});

test("a link whose tap the leave guard holds slides nothing in when the form saves later", () => {
  mount("/dashboard/products/new", "ios", { guarded: true });
  tapOn(byId("breadcrumb"));
  assert.equal(routerPush.mock.callCount(), 0, "the guard asks first");
  // « Keep editing », then the form saves and redirects to the list.
  tapOn(dialogButton("common.keepEditing"));
  commit("/dashboard/products");
  assert.equal(lastState(), null);
  assert.equal(motionAttribute(), null);
});

test("a link whose tap the leave guard lets through slides its page in", () => {
  mount("/dashboard/products/new", "ios", { guarded: true });
  tapOn(byId("breadcrumb"));
  tapOn(dialogButton("common.leaveWithoutSaving"));
  assert.deepEqual(
    routerPush.mock.calls.map((call) => call.arguments[0]),
    ["/dashboard/products"],
  );
  commit("/dashboard/products");
  assert.equal(lastState(), "pop");
});

test("a link whose default a listener on the document took (a file for the app) slides nothing", () => {
  mount("/dashboard/settings/export", "android");
  const takeOver = (event: Event) => event.preventDefault();
  document.addEventListener("click", takeOver, true);
  try {
    const link = document.createElement("a");
    link.id = "export";
    link.href = "/dashboard/settings";
    document.body.append(link);
    tapOn(link);
    commit("/dashboard/settings");
    assert.equal(lastState(), null);
  } finally {
    document.removeEventListener("click", takeOver, true);
  }
});

test("a tap on anything but a link to the page that commits plays nothing", () => {
  mount("/dashboard/reservations/r1/edit", "android");
  const page = document.createElement("div");
  page.innerHTML = `
    <input id="search" />
    <a id="items" href="/dashboard/reservations/r1/edit/items">Items</a>`;
  document.body.append(page);
  // Focusing a field, then the editor's own redirect.
  tapOn(byId("search"));
  commit("/dashboard/reservations/r1");
  assert.equal(lastState(), null);
  // A link, then a redirect elsewhere.
  tapOn(byId("items"));
  commit("/dashboard/reservations");
  assert.equal(lastState(), null);
  assert.equal(motionAttribute(), null);
});

test("the history keeps its own methods once the app's pages unmount", () => {
  const back = window.history.back;
  mount("/dashboard", "ios");
  assert.notEqual(window.history.back, back);
  act(() => root?.unmount());
  root = null;
  assert.equal(window.history.back, back);
});

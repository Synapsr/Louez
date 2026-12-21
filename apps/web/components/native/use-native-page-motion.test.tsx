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
Object.assign(globalThis, { location: window.location, PopStateEvent: window.PopStateEvent });

let pathname = "/dashboard";
mock.module("next/navigation", { namedExports: { usePathname: () => pathname } });

let useNativePageMotion: typeof import("./use-native-page-motion").useNativePageMotion;

before(async () => {
  ({ useNativePageMotion } = await import("./use-native-page-motion"));
});

type MotionState = ReturnType<typeof useNativePageMotion>;
const states: MotionState[] = [];

const Probe = ({ platform }: { platform: NativePlatform; at: string }) => {
  states.push(useNativePageMotion(platform));
  return null;
};

let root: Root | null = null;
let platform: NativePlatform = "android";
const historyBack = window.history.back;

/** The router commits `path`. */
const commit = (path: string) => {
  pathname = path;
  act(() => root?.render(<Probe platform={platform} at={path} />));
};

const mount = (path: string, on: NativePlatform) => {
  platform = on;
  window.history.replaceState(null, "", path);
  root = createRoot(document.createElement("div"));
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
  element.dispatchEvent(event);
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
  // The test's history steps itself: `back()` records the call only.
  window.history.back = mock.fn(() => {});
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  mock.timers.reset();
  window.history.back = historyBack;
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
  const key = lastState()?.transitionKey;
  popTo("/dashboard/reservations");
  commit("/dashboard/reservations");
  assert.equal(lastState()?.motion, "return");
  assert.equal(lastState()?.transitionKey, key, "no view transition");
  assert.equal(motionAttribute(), "return");
  assert.equal(document.documentElement.style.getPropertyValue("view-transition-name"), "");
  mock.timers.tick(700);
  assert.equal(motionAttribute(), null);
});

test("an iOS edge swipe plays nothing; an in-page back button returns", () => {
  mount("/dashboard/reservations/r1", "ios");
  popTo("/dashboard/reservations");
  commit("/dashboard/reservations");
  assert.equal(lastState()?.motion, null, "the WebView slid the page already");
  assert.equal(motionAttribute(), null);

  commit("/dashboard/reservations/r2");
  // The page's back button: router.back() calls history.back().
  window.history.back();
  popTo("/dashboard/reservations");
  commit("/dashboard/reservations");
  assert.equal(lastState()?.motion, "return");
  assert.equal(motionAttribute(), "return");
});

test("a tap on an in-app link slides its page in as a view transition", () => {
  mount("/dashboard/products", "ios");
  const key = lastState()?.transitionKey ?? 0;
  document.body.innerHTML = `<a href="/dashboard/products/p1"><span id="row">Bike</span></a>`;
  tapOn(byId("row"));
  commit("/dashboard/products/p1");
  assert.equal(lastState()?.motion, "push");
  assert.equal(lastState()?.transitionKey, key + 1);
  assert.equal(motionAttribute(), "push");
  assert.equal(document.documentElement.style.getPropertyValue("view-transition-name"), "root");
});

test("a tap on anything but a link to the page that commits plays nothing", () => {
  mount("/dashboard/reservations/r1/edit", "android");
  const key = lastState()?.transitionKey;
  document.body.innerHTML = `
    <input id="search" />
    <a id="items" href="/dashboard/reservations/r1/edit/items">Items</a>`;
  // Focusing a field, then the editor's own redirect.
  tapOn(byId("search"));
  commit("/dashboard/reservations/r1");
  assert.equal(lastState()?.motion, null);
  // A link, then a redirect elsewhere.
  tapOn(byId("items"));
  commit("/dashboard/reservations");
  assert.equal(lastState()?.motion, null);
  assert.equal(lastState()?.transitionKey, key);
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

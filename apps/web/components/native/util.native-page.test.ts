import "@/lib/testing/install-dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  NATIVE_TAB_BAR_HIDDEN_ATTRIBUTE,
  hasOpenOverlay,
  isScrolledToTop,
  markNativeTabBarHidden,
  pageScrollers,
} from "./util.native-page";

/** A scrolling area, shown unless `hidden` (a page kept in an `<Activity>`). */
function area(attribute: string, { scrollTop = 0, hidden = false } = {}): HTMLElement {
  const element = document.createElement("div");
  element.setAttribute(attribute, "");
  element.scrollTop = scrollTop;
  // happy-dom lays nothing out: a shown element gets one box, a hidden one none.
  element.getClientRects = () => ({ length: hidden ? 0 : 1 }) as DOMRectList;
  document.body.append(element);
  return element;
}

/** A Base UI dialog left open, shown unless `hidden` (on a page kept in an `<Activity>`). */
function openDialog({ hidden = false } = {}): HTMLElement {
  const popup = document.createElement("div");
  popup.setAttribute("data-slot", "dialog-popup");
  popup.setAttribute("data-open", "");
  popup.getClientRects = () => ({ length: hidden ? 0 : 1 }) as DOMRectList;
  document.body.append(popup);
  return popup;
}

afterEach(() => {
  document.body.replaceChildren();
});

test("an open dialog on screen is an overlay", () => {
  assert.equal(hasOpenOverlay(), false);
  openDialog();
  assert.equal(hasOpenOverlay(), true);
});

test("a dialog left open on a page the router hid is no overlay", () => {
  // The first product's dialog stays open on the product form once its
  // "Close" has taken the router to the product list.
  openDialog({ hidden: true });
  assert.equal(hasOpenOverlay(), false);

  openDialog();
  assert.equal(hasOpenOverlay(), true);
});

test("the planning scrolled down is not the page's top", () => {
  const content = area("data-dashboard-content");
  const planning = area("data-native-scroll-root", { scrollTop: 240 });
  assert.deepEqual(pageScrollers(), [content, planning]);
  assert.equal(isScrolledToTop(), false);

  planning.scrollTop = 0;
  assert.equal(isScrolledToTop(), true);
});

test("a view's scroller on a hidden page does not count", () => {
  const content = area("data-dashboard-content");
  area("data-native-scroll-root", { scrollTop: 240, hidden: true });
  assert.deepEqual(pageScrollers(), [content]);
  assert.equal(isScrolledToTop(), true);
});

test("<html> says while the page puts the tab bar aside", () => {
  const html = document.documentElement;
  markNativeTabBarHidden(true);
  assert.equal(html.hasAttribute(NATIVE_TAB_BAR_HIDDEN_ATTRIBUTE), true);

  markNativeTabBarHidden(false);
  assert.equal(html.hasAttribute(NATIVE_TAB_BAR_HIDDEN_ATTRIBUTE), false);
});

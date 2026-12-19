import "@/lib/testing/install-dom";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  NATIVE_TAB_BAR_HIDDEN_ATTRIBUTE,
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

afterEach(() => {
  document.body.replaceChildren();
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

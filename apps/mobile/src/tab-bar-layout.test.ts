import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ISLAND_MAX_WIDTH,
  activePillFrame,
  badgeText,
  isTabBarShown,
  islandBottomOffset,
  islandLayout,
  islandPath,
  keyboardCover,
  webViewBottomInset,
} from "./tab-bar-layout";

const iphone = { top: 59, bottom: 34, left: 0, right: 0 };
const gestureAndroid = { top: 24, bottom: 24, left: 0, right: 0 };

describe("islandBottomOffset", () => {
  it("rests just above the home indicator on iOS", () => {
    assert.equal(islandBottomOffset(34, "ios"), 26);
    assert.equal(islandBottomOffset(0, "ios"), 10);
  });

  it("floats above Android's system navigation", () => {
    assert.equal(islandBottomOffset(24, "android"), 32);
    assert.equal(islandBottomOffset(48, "android"), 56);
    assert.equal(islandBottomOffset(0, "android"), 10);
  });

  it("ignores impossible values", () => {
    assert.equal(islandBottomOffset(Number.NaN, "ios"), 10);
    assert.equal(islandBottomOffset(-5, "android"), 10);
  });
});

describe("islandLayout", () => {
  it("spans the phone's width with the dashboard's side gaps", () => {
    const layout = islandLayout(393, iphone, "ios");
    assert.equal(layout.left, 12);
    assert.equal(layout.width, 369);
    assert.equal(layout.height, 64);
    assert.equal(layout.slotWidth, (369 - 12) / 5);
    assert.deepEqual(layout.create, { size: 54, left: 158, top: -20 });
    assert.deepEqual(layout.notch, { size: 68, left: 151, top: -27 });
  });

  it("is centred and capped on wide screens", () => {
    const layout = islandLayout(1000, gestureAndroid, "android");
    assert.equal(layout.width, ISLAND_MAX_WIDTH);
    assert.equal(layout.left, Math.round(12 + (1000 - 24 - ISLAND_MAX_WIDTH) / 2));
  });

  it("keeps clear of landscape safe areas", () => {
    const layout = islandLayout(852, { top: 0, bottom: 21, left: 59, right: 59 }, "ios");
    assert.ok(layout.left >= 71);
  });
});

describe("activePillFrame", () => {
  it("sits inside its slot", () => {
    assert.deepEqual(activePillFrame("home", 70), { translateX: 8, width: 66, top: 6, height: 52 });
    assert.equal(activePillFrame("customers", 70).translateX, 6 + 3 * 70 + 2);
  });
});

describe("tab bar visibility and insets", () => {
  it("hides for the page, the keyboard and overlays", () => {
    assert.equal(
      isTabBarShown({ pageHidesTabBar: false, keyboardVisible: false, overlayOpen: false }),
      true,
    );
    assert.equal(
      isTabBarShown({ pageHidesTabBar: true, keyboardVisible: false, overlayOpen: false }),
      false,
    );
    assert.equal(
      isTabBarShown({ pageHidesTabBar: false, keyboardVisible: true, overlayOpen: false }),
      false,
    );
    assert.equal(
      isTabBarShown({ pageHidesTabBar: false, keyboardVisible: false, overlayOpen: true }),
      false,
    );
  });

  it("gives the page the island's height when it is shown", () => {
    assert.equal(
      webViewBottomInset({
        safeAreaBottom: 34,
        keyboardVisible: false,
        tabBarShown: true,
        platform: "ios",
      }),
      110,
    );
    assert.equal(
      webViewBottomInset({
        safeAreaBottom: 24,
        keyboardVisible: false,
        tabBarShown: true,
        platform: "android",
      }),
      116,
    );
  });

  it("gives the home indicator only when the island is away, nothing under the keyboard", () => {
    assert.equal(
      webViewBottomInset({
        safeAreaBottom: 34,
        keyboardVisible: false,
        tabBarShown: false,
        platform: "ios",
      }),
      34,
    );
    assert.equal(
      webViewBottomInset({
        safeAreaBottom: 34,
        keyboardVisible: true,
        tabBarShown: true,
        platform: "ios",
      }),
      0,
    );
  });
});

describe("keyboardCover", () => {
  it("ends an Android WebView at the keyboard's top, system navigation included", () => {
    assert.equal(
      keyboardCover({ keyboardHeight: 300, safeAreaBottom: 24, platform: "android" }),
      324,
    );
    assert.equal(keyboardCover({ keyboardHeight: 0, safeAreaBottom: 24, platform: "android" }), 0);
  });

  it("leaves iOS and impossible values alone", () => {
    assert.equal(keyboardCover({ keyboardHeight: 300, safeAreaBottom: 34, platform: "ios" }), 0);
    assert.equal(
      keyboardCover({ keyboardHeight: Number.NaN, safeAreaBottom: 24, platform: "android" }),
      0,
    );
  });
});

describe("islandPath", () => {
  it("cuts the notch around the + disc into the top edge", () => {
    const path = islandPath(366);
    assert.match(
      path,
      /^M32,0 H149\.53 A34,34 0 1 0 216\.47,0 H334 A32,32 0 0 1 334,64 H32 A32,32 0 0 1 32,0 Z$/,
    );
  });

  it("falls back to a plain capsule when too narrow", () => {
    assert.doesNotMatch(islandPath(100), /A34/);
  });
});

describe("badgeText", () => {
  it("shows counts up to 99, then 99+", () => {
    assert.equal(badgeText(0), null);
    assert.equal(badgeText(3), "3");
    assert.equal(badgeText(120), "99+");
    assert.equal(badgeText(Number.NaN), null);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type AndroidBackState, androidBackAction } from "./android-back";

const base: AndroidBackState = {
  screen: "tab",
  tab: "reservations",
  sheetOpen: false,
  overlayOpen: false,
  canGoBack: false,
  onTabRoot: true,
};

describe("androidBackAction", () => {
  it("lets the navigator close a native sheet first", () => {
    assert.equal(
      androidBackAction({ ...base, sheetOpen: true, overlayOpen: true, canGoBack: true }),
      "pass",
    );
  });

  it("closes the page's overlay before going back", () => {
    assert.equal(
      androidBackAction({ ...base, overlayOpen: true, canGoBack: true }),
      "close-overlay",
    );
    assert.equal(
      androidBackAction({ ...base, screen: "signed-out", tab: null, overlayOpen: true }),
      "close-overlay",
    );
  });

  it("goes back in the page when it can", () => {
    assert.equal(androidBackAction({ ...base, canGoBack: true, onTabRoot: false }), "page-back");
    assert.equal(
      androidBackAction({ ...base, screen: "full-screen", tab: null, canGoBack: true }),
      "page-back",
    );
  });

  it("returns to the tab root, then to Home, then leaves", () => {
    assert.equal(androidBackAction({ ...base, onTabRoot: false }), "tab-root");
    assert.equal(androidBackAction(base), "home-tab");
    assert.equal(androidBackAction({ ...base, tab: "home" }), "pass");
  });

  it("closes a full-screen page without history", () => {
    assert.equal(androidBackAction({ ...base, screen: "full-screen", tab: null }), "close-screen");
  });

  it("leaves the app from the first signed-out page", () => {
    assert.equal(
      androidBackAction({ ...base, screen: "signed-out", tab: null, onTabRoot: false }),
      "pass",
    );
  });
});

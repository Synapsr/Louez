import assert from "node:assert/strict";
import { test } from "node:test";

import { forgetAccountStorage, isAccountStorageKey } from "./account-storage";

const memoryStorage = (entries: Record<string, string>) => {
  const values = new Map(Object.entries(entries));
  let cleared = false;
  return {
    values,
    wasCleared: () => cleared,
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => {
      values.delete(key);
    },
    clear: () => {
      cleared = true;
      values.clear();
    },
  };
};

test("a sign-out forgets the account's keys and keeps the device's preferences", () => {
  const local = memoryStorage({
    "louez:product-tab:store1:product1": "units",
    "louez:products:collapsed-sections:store1": '["c1"]',
    "louez:reservations-view:v1:store1": "calendar",
    "reservations-timeline-filters:v1:store1": '{"productIds":["p1"]}',
    "louez-demo-guide:store1": "{}",
    "planning-collapsed-products": '["p1"]',
    theme: "dark",
    sidebar_state: "true",
    "louez:ai-chat:history-panel": "open",
    "louez.online-store.panel-width": "420",
    "louez:products:group-by-category": "1",
    "louez:push-primer-dismissed-at": "1",
    "louez:pwa-install-dismissed-at": "1",
    "louez-review-prompt-dismissed": "1",
    ph_phc_key_posthog: "{}",
  });
  const session = memoryStorage({ "louez:product-copy-draft": "{}", "louez-show-welcome": "1" });

  forgetAccountStorage(
    () => local,
    () => session,
  );

  assert.deepEqual([...local.values.keys()].sort(), [
    "louez-review-prompt-dismissed",
    "louez.online-store.panel-width",
    "louez:ai-chat:history-panel",
    "louez:products:group-by-category",
    "louez:push-primer-dismissed-at",
    "louez:pwa-install-dismissed-at",
    "ph_phc_key_posthog",
    "sidebar_state",
    "theme",
  ]);
  assert.equal(session.wasCleared(), true, "the tab's session flags and drafts go");
});

test("only the account's keys are the account's", () => {
  assert.equal(isAccountStorageKey("louez:product-tab:s:p"), true);
  assert.equal(isAccountStorageKey("planning-collapsed-products"), true);
  assert.equal(isAccountStorageKey("planning-collapsed-products-2"), false);
  assert.equal(isAccountStorageKey("theme"), false);
});

test("a storage that refuses is no failure", () => {
  const refusing = {
    get length(): number {
      throw new Error("SecurityError");
    },
    key: () => null,
    removeItem: () => {},
  };
  assert.doesNotThrow(() =>
    forgetAccountStorage(
      () => refusing,
      () => ({
        clear: () => {
          throw new Error("SecurityError");
        },
      }),
    ),
  );
});

test("a refused localStorage still lets the tab's session be forgotten", () => {
  const session = memoryStorage({ "louez:onboarding-draft:profile:user-1": "{}" });
  forgetAccountStorage(
    () => {
      throw new Error("SecurityError");
    },
    () => session,
  );
  assert.equal(session.wasCleared(), true);
});

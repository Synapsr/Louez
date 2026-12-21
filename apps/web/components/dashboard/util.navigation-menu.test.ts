import assert from "node:assert/strict";
import { test } from "node:test";

import type { AiCreditsBalanceResponse } from "@/app/api/dashboard/ai-credits/route";

import {
  NAVIGATION_MENU_GROUPS,
  type NavigationMenuGroup,
  getMenuSubItems,
  groupNavigationItemsForMenu,
  toNavigationAiCredits,
} from "./util.navigation-menu";

const balance = (overrides: Partial<AiCreditsBalanceResponse>): AiCreditsBalanceResponse => ({
  enabled: true,
  totalCredits: 12,
  monthlyIncludedCredits: null,
  monthlyRemainingCredits: null,
  prepaidCredits: 0,
  low: false,
  hasUsedCredits: true,
  imageEnhanceCredits: 0,
  imageBgRemovalCredits: 0,
  voiceCreditsPerMinute: 0,
  ...overrides,
});

test("the layout's snapshot stands until the live balance loads", () => {
  const snapshot = { low: true, credits: 3, hasUsedCredits: true };
  assert.equal(toNavigationAiCredits(undefined, snapshot), snapshot);
  assert.equal(toNavigationAiCredits(undefined, null), null);
});

test("the live balance replaces the snapshot, and credits turned off remove the wallet", () => {
  const snapshot = { low: true, credits: 3, hasUsedCredits: true };
  assert.deepEqual(toNavigationAiCredits(balance({ totalCredits: 40, low: false }), snapshot), {
    low: false,
    credits: 40,
    hasUsedCredits: true,
  });
  assert.equal(toNavigationAiCredits(balance({ enabled: false }), snapshot), null);
});

test("Menu groups keep the navigation's order and leave empty groups out", () => {
  const items: { key: string; menuGroup: NavigationMenuGroup }[] = [
    { key: "home", menuGroup: "activity" },
    { key: "settings", menuGroup: "management" },
    { key: "analytics", menuGroup: "activity" },
  ];

  assert.deepEqual(
    groupNavigationItemsForMenu(items).map(({ group, items: groupItems }) => [
      group,
      groupItems.map((item) => item.key),
    ]),
    [
      ["activity", ["home", "analytics"]],
      ["management", ["settings"]],
    ],
  );
  assert.deepEqual(NAVIGATION_MENU_GROUPS, ["activity", "assistant", "store", "management"]);
});

test("a sub-page at the entry's own address is not listed twice", () => {
  assert.deepEqual(
    getMenuSubItems({
      href: "/dashboard/visibility",
      items: [
        { href: "/dashboard/visibility" },
        { href: "/dashboard/visibility/ai" },
        { href: "/dashboard/visibility/partners" },
      ],
    }).map((subItem) => subItem.href),
    ["/dashboard/visibility/ai", "/dashboard/visibility/partners"],
  );
  assert.deepEqual(getMenuSubItems({ href: "/dashboard/team" }), []);
});

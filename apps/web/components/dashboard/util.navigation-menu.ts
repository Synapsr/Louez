import type { AiCreditsBalanceResponse } from "@/app/api/dashboard/ai-credits/route";

/**
 * The AI wallet as the navigation shows it. null = paid AI credits disabled
 * for this deployment: no wallet entry. `credits` null = unlimited allowance
 * (no count worth showing). A zero count stays silent until the store has
 * actually spent a credit.
 */
export type NavigationAiCredits = {
  low: boolean;
  credits: number | null;
  hasUsedCredits: boolean;
};

/** The Menu page's groups, in the order it lists them. */
export const NAVIGATION_MENU_GROUPS = ["activity", "assistant", "store", "management"] as const;

export type NavigationMenuGroup = (typeof NAVIGATION_MENU_GROUPS)[number];

/**
 * The live balance once it has loaded, the layout's snapshot until then. A
 * balance that says credits are off removes the wallet entry.
 */
export const toNavigationAiCredits = (
  balance: AiCreditsBalanceResponse | undefined,
  snapshot: NavigationAiCredits | null,
): NavigationAiCredits | null => {
  if (!balance) return snapshot;
  if (!balance.enabled) return null;
  return {
    low: balance.low,
    credits: balance.totalCredits,
    hasUsedCredits: balance.hasUsedCredits,
  };
};

/** The navigation's entries, by Menu group, in the navigation's order; empty groups left out. */
export const groupNavigationItemsForMenu = <Item extends { menuGroup: NavigationMenuGroup }>(
  items: readonly Item[],
): { group: NavigationMenuGroup; items: Item[] }[] =>
  NAVIGATION_MENU_GROUPS.map((group) => ({
    group,
    items: items.filter((item) => item.menuGroup === group),
  })).filter(({ items: groupItems }) => groupItems.length > 0);

/**
 * The pages listed under an entry on the Menu page. The entry's own row
 * already opens its first page (« Se faire connaître » opens « Premiers
 * clients »), so a sub-page at the same address is not listed twice.
 */
export const getMenuSubItems = <SubItem extends { href: string }>(item: {
  href: string;
  items?: readonly SubItem[];
}): SubItem[] => (item.items ?? []).filter((subItem) => subItem.href !== item.href);

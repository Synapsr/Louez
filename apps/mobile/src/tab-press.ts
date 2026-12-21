/**
 * What a press on the tab bar does. Pure (no React Native import).
 *
 * Create is an action, never a destination: it opens the Create sheet and the
 * selected tab never changes. The active tab pressed again goes back to its
 * root, or, already there, tells the page (`tab.reselected`: back to the top).
 */
import type { NativeTabId } from "./bridge/protocol";
import type { ShellHaptic } from "./haptics-map";
import type { TabBarItem } from "./tab-bar-layout";

export type TabPressDecision =
  | { kind: "open-create" }
  | { kind: "select"; tab: NativeTabId }
  /** Active tab, away from its root: load the root. */
  | { kind: "go-to-root"; tab: NativeTabId }
  /** Active tab on its root: send `tab.reselected`. */
  | { kind: "reselect"; tab: NativeTabId };

export function decideTabPress(
  item: TabBarItem,
  activeTab: NativeTabId,
  activeOnRoot: boolean,
): TabPressDecision {
  if (item === "create") return { kind: "open-create" };
  if (item !== activeTab) return { kind: "select", tab: item };
  return activeOnRoot ? { kind: "reselect", tab: item } : { kind: "go-to-root", tab: item };
}

export function hapticForTabPress(decision: TabPressDecision): ShellHaptic {
  switch (decision.kind) {
    case "open-create":
      return "createPress";
    case "select":
      return "tabSelect";
    case "go-to-root":
    case "reselect":
      return "tabReselect";
  }
}

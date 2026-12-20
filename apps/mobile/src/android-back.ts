/**
 * Android's Back (button or edge swipe), decided at the press from what the
 * shell already knows: no round trip with the page. Pure (no React Native
 * import) so it runs under `node --test`.
 */
import type { NativeTabId } from "./bridge/protocol";
import type { ScreenKind } from "./navigation";

export type AndroidBackAction =
  /** The page reported an open dialog, sheet or drawer: ask it to close it (`overlay.close`). */
  | "close-overlay"
  /** Go back in the WebView's own history. */
  | "page-back"
  /** Load the tab's root page (a page opened from elsewhere has no history to go back to). */
  | "tab-root"
  /** Show the Home tab. */
  | "home-tab"
  /** Close the full-screen page and show the tabs again. */
  | "close-screen"
  /** The full-screen page has no way back to the tabs: the app goes to the background. */
  | "leave-app"
  /** Not ours: a native sheet closes, or the system sends the app to the background. */
  | "pass";

export interface AndroidBackState {
  screen: ScreenKind;
  /** The tab on screen (tabs only). */
  tab: NativeTabId | null;
  /** A native sheet (Create) is up: the navigator closes it. */
  sheetOpen: boolean;
  /** The page on screen reported an open overlay. */
  overlayOpen: boolean;
  /** The WebView on screen can go back in its history. */
  canGoBack: boolean;
  /** The tab is on its own root page. */
  onTabRoot: boolean;
  /** The full-screen page offers a way back to the tabs (shell-state.ts `fullScreenClosable`). */
  closable: boolean;
}

export function androidBackAction(state: AndroidBackState): AndroidBackAction {
  if (state.sheetOpen) return "pass";
  if (state.overlayOpen) return "close-overlay";
  if (state.canGoBack) return "page-back";
  if (state.screen === "full-screen") return state.closable ? "close-screen" : "leave-app";
  if (state.screen === "signed-out") return "pass";
  if (!state.onTabRoot) return "tab-root";
  if (state.tab !== null && state.tab !== "home") return "home-tab";
  return "pass";
}

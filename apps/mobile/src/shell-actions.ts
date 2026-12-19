/**
 * What the shell does: each action changes the state (shell-state.ts) and
 * moves the native screens to match (Expo Router), so the two never drift.
 */
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Alert, Linking } from "react-native";

import { NATIVE_TAB_ROOTS, type NativeTabId } from "./bridge/protocol";
import { currentStrings } from "./i18n/use-strings";
import type { ShellSignal } from "./bridge/validate";
import { type NavigationDecision, isOnTabRoot } from "./navigation";
import { setAppBadge } from "./app-badge";
import { playHaptic } from "./haptics";
import {
  type ScreenKey,
  badgeSignal,
  closeFullScreen,
  enterSignedOut,
  enterTabs,
  flagSignal,
  openFullScreen,
  openInTab,
  pageSignal,
  reloadTabs,
  selectTab,
  tabOf,
} from "./shell-state";
import { shellStore } from "./shell-store";
import type { TabBarItem } from "./tab-bar-layout";
import { decideTabPress, hapticForTabPress } from "./tab-press";
import { PALETTES } from "./theme";
import { webViews } from "./webview-registry";

/** Expo Router paths of the native screens over the tabs. */
export const CREATE_SHEET_PATH = "/create";
export const FULL_SCREEN_PATH = "/page";

/** Closes the Create sheet and the full-screen page, if up. */
function dismissModals(): void {
  if (router.canDismiss()) router.dismissAll();
}

export function showTab(tab: NativeTabId): void {
  shellStore.update((state) => selectTab(state, tab));
}

/**
 * A press on the tab bar: another tab, the active one again (its root, or
 * back to the top of it), or the Create sheet.
 */
export function pressTabBarItem(item: TabBarItem): void {
  const { activeTab, mode } = shellStore.get();
  if (mode !== "tabs") return;
  const onRoot = isOnTabRoot(webViews.get(activeTab)?.currentPath() ?? null, activeTab);
  const decision = decideTabPress(item, activeTab, onRoot);
  playHaptic(hapticForTabPress(decision));
  switch (decision.kind) {
    case "open-create":
      router.push(CREATE_SHEET_PATH);
      break;
    case "select":
      showTab(decision.tab);
      break;
    case "go-to-root":
      openTabRoot(decision.tab);
      break;
    case "reselect":
      webViews.get(decision.tab)?.deliver({ type: "tab.reselected" });
      break;
  }
}

/** Opens a dashboard page in a tab (null: the tab on screen), closing what covers the tabs. */
export function openPageInTab(tab: NativeTabId | null, path: string): void {
  const state = shellStore.get();
  if (state.mode !== "tabs") return;
  if (state.fullScreen || state.createSheetOpen) {
    shellStore.update(closeFullScreen);
    dismissModals();
  }
  shellStore.update((current) => openInTab(current, tab, path));
}

let pendingPage: { tab: NativeTabId | null; path: string } | null = null;

/**
 * A notification or a link to a dashboard page: opened now, or once the user
 * is signed in again (the sign-in page shows first).
 */
export function openPageWhenSignedIn(tab: NativeTabId | null, path: string): void {
  if (shellStore.get().mode === "tabs") {
    openPageInTab(tab, path);
    return;
  }
  pendingPage = { tab, path };
}

/** Opens the page waiting for the sign-in once the tabs are back. */
export function watchPendingPage(): () => void {
  return shellStore.subscribe(() => {
    const page = pendingPage;
    if (!page || shellStore.get().mode !== "tabs") return;
    pendingPage = null;
    // After the change being announced, not inside it.
    setTimeout(() => openPageInTab(page.tab, page.path), 0);
  });
}

/** Loads a tab's own root page. */
export function openTabRoot(tab: NativeTabId): void {
  webViews.get(tab)?.open(NATIVE_TAB_ROOTS[tab]);
}

export function openFullScreenPage(path: string, opener: NativeTabId | null): void {
  if (shellStore.get().mode !== "tabs") return;
  const alreadyShown = shellStore.get().fullScreen !== null;
  shellStore.update((state) => openFullScreen(state, path, opener));
  if (!alreadyShown) router.push(FULL_SCREEN_PATH);
}

/**
 * Back to the tabs. The tab it was opened from reloads its page (unless it
 * is about to open another one): what the full-screen page changed (the
 * store, its settings) shows there at once. The web does not say whether
 * anything changed.
 */
export function closeFullScreenPage(
  options: { reloadOpener: boolean } = { reloadOpener: true },
): void {
  const page = shellStore.get().fullScreen;
  if (!page) return;
  shellStore.update(closeFullScreen);
  if (router.canGoBack()) router.back();
  if (options.reloadOpener) webViews.get(page.opener)?.reload();
}

/** The session ended: the tabs go, a single WebView shows the sign-in page. */
export function signOut(path: string): void {
  if (shellStore.get().mode === "signed-out") return;
  dismissModals();
  shellStore.update((state) => enterSignedOut(state, path));
}

/** The signed-out WebView reached the dashboard: the tabs come back on that page. */
export function signIn(path: string): void {
  shellStore.update((state) => enterTabs(state, path));
}

/** The user or the store changed under a tab's feet: a new WebView. */
export function remountTab(tab: NativeTabId): void {
  shellStore.update((state) => reloadTabs(state, [tab]));
}

export function openInAppBrowser(url: string): Promise<unknown> {
  const palette = PALETTES[shellStore.get().latestPage?.theme ?? "light"];
  return WebBrowser.openBrowserAsync(url, {
    controlsColor: palette.accent,
    toolbarColor: palette.surface,
    presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    enableBarCollapsing: true,
    showTitle: true,
  });
}

/** A shell signal from the page of `from`. */
export function applySignal(from: ScreenKey, signal: ShellSignal): void {
  switch (signal.type) {
    case "page": {
      const wasSignedOut = shellStore.get().mode === "signed-out";
      shellStore.update((state) => pageSignal(state, from, signal.params));
      // Signed out from a page that said so: the modals over the tabs go too.
      if (!wasSignedOut && shellStore.get().mode === "signed-out") dismissModals();
      break;
    }
    case "chrome":
      shellStore.update((state) =>
        flagSignal(state, "tabBarHidden", from, signal.params.tabBarHidden),
      );
      break;
    case "overlay":
      shellStore.update((state) => flagSignal(state, "overlayOpen", from, signal.params.open));
      break;
    case "scroll":
      shellStore.update((state) => flagSignal(state, "atTop", from, signal.params.atTop));
      break;
    case "badge":
      shellStore.update((state) => badgeSignal(state, signal.params.pendingReservations));
      setAppBadge(signal.params.pendingReservations);
      break;
  }
}

function showPurchaseAlert(): void {
  const strings = currentStrings();
  Alert.alert(strings.purchaseTitle, strings.purchaseBody, [{ text: strings.ok }]);
}

/**
 * Carries out a navigation decision (navigation.ts) taken for the WebView of
 * `from`. True when that WebView loads the URL itself.
 */
export function runNavigationDecision(
  decision: NavigationDecision,
  from: ScreenKey,
  options: { sideEffects: boolean },
): boolean {
  if (decision.action === "load") return true;
  // A repeat of a navigation already handled: refused again, nothing else.
  if (!options.sideEffects) return false;
  switch (decision.action) {
    case "block":
      break;
    case "switch-tab":
      openPageInTab(decision.tab, decision.path);
      break;
    case "open-in-tab": {
      const opener = shellStore.get().fullScreen?.opener ?? null;
      const target = decision.tab ?? opener;
      closeFullScreenPage({ reloadOpener: target !== opener });
      openPageInTab(target, decision.path);
      break;
    }
    case "signed-out":
      signOut(decision.path);
      break;
    case "full-screen":
      openFullScreenPage(decision.path, tabOf(from));
      break;
    case "download":
      webViews.get(from)?.deliver({ type: "file.download", url: decision.url });
      break;
    case "purchase":
      showPurchaseAlert();
      break;
    case "in-app-browser":
      openInAppBrowser(decision.url).catch(() => {});
      break;
    case "system":
      Linking.openURL(decision.url).catch(() => {});
      break;
  }
  return false;
}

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
import { type NavigationDecision, isOnTabRoot, tabAfterFullScreen } from "./navigation";
import { clearAppNotifications, setAppBadge } from "./app-badge";
import { clearTransferFiles } from "./bridge/files";
import { BACKEND_ORIGIN } from "./config";
import { playHaptic } from "./haptics";
import {
  type ScreenKey,
  badgeSignal,
  closeFullScreen,
  enterSignedOut,
  enterTabs,
  flagSignal,
  hasSessionToForget,
  openDestination,
  openFullScreen,
  openInTab,
  pageSignal,
  reloadTabs,
  selectTab,
  setAsideTab,
  tabOf,
  visibleScreen,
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

/** Closes the full-screen page and the Create sheet, if they cover the tabs. */
function uncoverTabs(): void {
  const state = shellStore.get();
  if (state.mode !== "tabs" || (!state.fullScreen && !state.createSheetOpen)) return;
  shellStore.update(closeFullScreen);
  dismissModals();
}

/** Opens a dashboard page in a tab (null: the tab on screen), closing what covers the tabs. */
export function openPageInTab(tab: NativeTabId | null, path: string): void {
  if (shellStore.get().mode !== "tabs") return;
  uncoverTabs();
  shellStore.update((current) => openInTab(current, tab, path));
}

/**
 * A notification or a link to a dashboard page: opened now, and kept until
 * its tab shows it signed in. At launch the tabs show before the session is
 * known: when the sign-in page comes first, the page opens once signed in.
 */
export function openPageWhenSignedIn(tab: NativeTabId | null, path: string): void {
  uncoverTabs();
  shellStore.update((current) => openDestination(current, tab, path));
}

/** The screen on top (the full-screen page, the signed-out page or the tab on screen). */
export function isOnScreen(screen: ScreenKey): boolean {
  return visibleScreen(shellStore.get()) === screen;
}

/**
 * Whether a page of `screen` may show something over the app now (a viewer,
 * the share sheet, a browser): only from the screen on top, the Create sheet
 * closed. A tab left behind (a download that ended after the switch) may not.
 */
export function mayPresentFrom(screen: ScreenKey): boolean {
  return isOnScreen(screen) && !shellStore.get().createSheetOpen;
}

/**
 * A tab behind the screen had its first page refused, or reached a page
 * that is not its own: unmounted, it starts over at its root once shown
 * (shell-state.ts `setAsideTab`). False for the tab on screen, which stays.
 */
export function setTabAside(tab: NativeTabId): boolean {
  const before = shellStore.get();
  shellStore.update((state) => setAsideTab(state, tab));
  return shellStore.get() !== before;
}

/** Loads a tab's own root page. */
export function openTabRoot(tab: NativeTabId): void {
  webViews.get(tab)?.open(NATIVE_TAB_ROOTS[tab]);
}

export function openFullScreenPage(
  path: string,
  opener: NativeTabId | null,
  prompted = true,
): void {
  if (shellStore.get().mode !== "tabs") return;
  const alreadyShown = shellStore.get().fullScreen !== null;
  shellStore.update((state) => openFullScreen(state, path, opener, prompted));
  if (!alreadyShown) router.push(FULL_SCREEN_PATH);
}

/**
 * Back to the tabs. The tab it was opened from loads again (unless it is
 * about to open another page): what the full-screen page changed (the
 * store, its settings) shows there at once, the web does not say whether
 * anything changed. A tab whose own load opened the page starts over at its
 * root (navigation.ts `tabAfterFullScreen`), and the same page coming
 * straight back from it stays (shell-state.ts `reopenGuard`).
 */
export function closeFullScreenPage(
  options: { reloadOpener: boolean } = { reloadOpener: true },
): void {
  const page = shellStore.get().fullScreen;
  if (!page) return;
  const reopening = options.reloadOpener ? { tab: page.opener, path: page.path } : null;
  shellStore.update((state) => closeFullScreen(state, reopening));
  if (router.canGoBack()) router.back();
  if (reopening) showTabAgain(reopening.tab);
}

function showTabAgain(tab: NativeTabId): void {
  const handle = webViews.get(tab);
  if (!handle) return;
  const shown = { loaded: handle.hasLoaded(), page: handle.currentPath() };
  if (tabAfterFullScreen(tab, shown, BACKEND_ORIGIN) === "root") handle.open(NATIVE_TAB_ROOTS[tab]);
  else handle.reload();
}

const sessionEndCleanups = new Set<() => void>();

/**
 * Adds what else goes when the session ends. The bridge registers its files
 * in transit here: it imports this module, so this one cannot import it.
 */
export function onSessionEnd(cleanup: () => void): void {
  sessionEndCleanups.add(cleanup);
}

/**
 * What the session left on the phone once it ended: the badge and its
 * notifications, the WebViews' cache and storage, files in transit. Runs
 * while the tabs' WebViews are still there. Without a session confirmed
 * (`hasSessionToForget`), the pages' storage stays.
 */
function forgetSession(storage: boolean): void {
  clearAppNotifications();
  webViews.clearData(storage);
  for (const cleanup of sessionEndCleanups) cleanup();
  clearTransferFiles();
}

/** The session ended: the tabs go, a single WebView shows the sign-in page. */
export function signOut(path: string): void {
  const before = shellStore.get();
  if (before.mode === "signed-out") return;
  dismissModals();
  forgetSession(hasSessionToForget(before));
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
      const before = shellStore.get();
      shellStore.update((state) => pageSignal(state, from, signal.params));
      // Signed out from a page that said so: the modals over the tabs go too.
      if (before.mode !== "signed-out" && shellStore.get().mode === "signed-out") {
        dismissModals();
        forgetSession(hasSessionToForget(before));
      }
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
      break;
    case "appBadge":
      // Every store of the account, as a push counts it: not the store shown.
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
 * `from`. True when that WebView loads the URL itself. `prompted`: the user
 * touched that WebView just before (a page sent there on its own may lock).
 */
export function runNavigationDecision(
  decision: NavigationDecision,
  from: ScreenKey,
  options: { sideEffects: boolean; prompted?: boolean },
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
      openFullScreenPage(decision.path, tabOf(from), options.prompted ?? true);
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

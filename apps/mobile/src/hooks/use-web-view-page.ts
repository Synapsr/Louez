import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import type { WebView } from "react-native-webview";
import type {
  WebViewErrorEvent,
  WebViewHttpErrorEvent,
  WebViewNavigation,
  WebViewNavigationEvent,
} from "react-native-webview/lib/WebViewTypes";

import { navigateScript } from "../bridge/injected";
import { BACKEND_ORIGIN, urlFor } from "../config";
import { pageOfUrl, sessionChangeFor } from "../navigation";
import { PageLoad } from "../page-load";
import { signIn, signOut } from "../shell-actions";
import {
  type ScreenKey,
  dashboardLoaded,
  documentStarted,
  kindOf,
  pageShown,
  tabOf,
  visibleScreen,
} from "../shell-state";
import { shellStore } from "../shell-store";
import { tabWarmup } from "../tab-warmup";
import { dropTransfersOf } from "../bridge/handlers";
import type { DocumentScope } from "../bridge/request-gate";
import { useOnline } from "./use-online";

export interface WebViewPage {
  /** Key and first address of the WebView: a new key mounts a new one. */
  mount: { key: number; url: string };
  failed: boolean;
  loaded: boolean;
  refreshing: boolean;
  /** Loads a dashboard page (`/dashboard…`). */
  open(path: string): void;
  retry(): void;
  /** Loads the page again (a fresh WebView if it failed). */
  reload(): void;
  refresh(): void;
  canGoBack(): boolean;
  currentPath(): string | null;
  /** A page of this WebView loaded (no error followed). */
  hasLoaded(): boolean;
  handlers: {
    onLoadStart(event: WebViewNavigationEvent): void;
    onLoadEnd(event: WebViewNavigationEvent | WebViewErrorEvent): void;
    onError(event: WebViewErrorEvent): void;
    onHttpError(event: WebViewHttpErrorEvent): void;
    onNavigationStateChange(event: WebViewNavigation): void;
    onContentProcessDidTerminate(): void;
    onRenderProcessGone(): void;
  };
}

const PLATFORM = Platform.OS === "android" ? "android" : "ios";

/** Applies what a page reached says about the session (navigation.ts `sessionChangeFor`). */
function followSession(screen: ScreenKey, url: string): void {
  const change = sessionChangeFor(url, { origin: BACKEND_ORIGIN, screen: kindOf(screen) });
  if (change?.action === "signed-out") signOut(change.path);
  if (change?.action === "signed-in") signIn(change.path);
}

/** The first page on screen (or its error view) hides the splash. */
function markShownIfVisible(screen: ScreenKey): void {
  if (visibleScreen(shellStore.get()) === screen) shellStore.update(pageShown);
}

/**
 * The life of one WebView's pages: loads, errors and server errors (with a
 * retry that mounts a fresh WebView, also by itself when the phone is back
 * online), pull to refresh, a lost web engine, and the session the pages
 * show. A page counts as loaded (its tab warms the others) only once no
 * error followed its end of load (page-load.ts).
 */
export function useWebViewPage(options: {
  screen: ScreenKey;
  ref: RefObject<WebView<object> | null>;
  initialPath: string;
  /** Called at each end of load (the insets of the new page, for one). */
  onPageLoaded(): void;
  /** Transfers of this WebView's documents. */
  owner: string;
  /** Moved on at each new document and each new WebView (request-gate.ts). */
  scope: DocumentScope;
}): WebViewPage {
  const { screen, ref, initialPath, onPageLoaded, owner, scope } = options;
  const [mount, setMount] = useState(() => ({ key: 0, url: urlFor(initialPath) }));
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const nav = useRef({ url: mount.url, canGoBack: false, loadedThisMount: false });

  const [load] = useState(() => new PageLoad({ platform: PLATFORM }));
  // Nothing of an unmounted WebView fires later.
  useEffect(() => () => load.reset(), [load]);

  /** No error followed the end of load: the page counts as loaded. */
  const confirmLoaded = useCallback(
    (url: string) => {
      nav.current.loadedThisMount = true;
      const tab = tabOf(screen);
      if (tab) tabWarmup.markLoaded(tab);
      shellStore.update((state) => dashboardLoaded(state, screen, pageOfUrl(url, BACKEND_ORIGIN)));
    },
    [screen],
  );

  const fail = useCallback(() => {
    nav.current.loadedThisMount = false;
    setFailed(true);
    setLoaded(false);
    setRefreshing(false);
    const tab = tabOf(screen);
    if (tab) tabWarmup.markFailed(tab);
    markShownIfVisible(screen);
  }, [screen]);

  const remount = useCallback(
    (url: string) => {
      nav.current = { url, canGoBack: false, loadedThisMount: false };
      scope.next();
      load.reset();
      setFailed(false);
      setLoaded(false);
      setRefreshing(false);
      setMount((current) => ({ key: current.key + 1, url }));
    },
    [load, scope],
  );

  const open = useCallback(
    (path: string) => {
      const url = urlFor(path);
      // A WebView that failed, or never loaded, starts over on the page.
      if (load.hasFailed || !nav.current.loadedThisMount) {
        remount(url);
        return;
      }
      ref.current?.injectJavaScript(navigateScript(url));
    },
    [ref, remount, load],
  );

  const retry = useCallback(() => remount(nav.current.url), [remount]);

  // Back online: a page that failed loads again without a tap.
  const online = useOnline();
  const wasOnline = useRef(online);
  useEffect(() => {
    const cameBack = online && !wasOnline.current;
    wasOnline.current = online;
    if (cameBack && failed) retry();
  }, [online, failed, retry]);

  const reload = useCallback(() => {
    if (load.hasFailed || !nav.current.loadedThisMount) remount(nav.current.url);
    else ref.current?.reload();
  }, [ref, remount, load]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    ref.current?.reload();
  }, [ref]);

  const handlers: WebViewPage["handlers"] = {
    onLoadStart(event) {
      // Android also reports a client-side history change here, not loading.
      if (PLATFORM === "android" && event.nativeEvent.loading === false) return;
      nav.current.url = event.nativeEvent.url || nav.current.url;
      scope.next();
      shellStore.update((state) => documentStarted(state, screen));
      dropTransfersOf(owner);
    },
    onNavigationStateChange(event) {
      nav.current.url = event.url || nav.current.url;
      nav.current.canGoBack = event.canGoBack;
      if (!event.loading) followSession(screen, event.url);
    },
    onLoadEnd(event) {
      setRefreshing(false);
      // Shown at once; counted as loaded once confirmed (Android sends a
      // failed load's end before its error).
      if (load.loadEnd(event.nativeEvent, confirmLoaded)) {
        setLoaded(true);
        followSession(screen, event.nativeEvent.url);
        onPageLoaded();
      }
      markShownIfVisible(screen);
    },
    onError(event) {
      if (load.error(event.nativeEvent)) fail();
    },
    onHttpError(event) {
      // Main document only: a server error (5xx) shows the error view.
      if (load.httpError(event.nativeEvent)) fail();
    },
    onContentProcessDidTerminate() {
      // iOS: the web content process was killed (memory); the WebView survives.
      ref.current?.reload();
    },
    onRenderProcessGone() {
      // Android: the renderer is gone with this WebView; a new one takes over.
      remount(nav.current.url);
    },
  };

  return {
    mount,
    failed,
    loaded,
    refreshing,
    open,
    retry,
    reload,
    refresh,
    canGoBack: () => nav.current.canGoBack,
    currentPath: () => pageOfUrl(nav.current.url, BACKEND_ORIGIN),
    hasLoaded: () => nav.current.loadedThisMount,
    handlers,
  };
}

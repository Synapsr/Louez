import { useRef, useState } from "react";
import type {
  ShouldStartLoadRequest,
  WebViewNavigation,
  WebViewOpenWindowEvent,
} from "react-native-webview/lib/WebViewTypes";

import { BACKEND_ORIGIN } from "../config";
import { EffectGate } from "../effect-gate";
import { NATIVE_TAB_ROOTS } from "../bridge/protocol";
import {
  type NavigationDecision,
  decideNavigation,
  decideNewWindow,
  decideReachedPage,
  guardDecision,
  leaveReachedPage,
  pageOfUrl,
} from "../navigation";
import { isOnScreen, runNavigationDecision, setTabAside, signIn } from "../shell-actions";
import { type ScreenKey, kindOf, tabOf } from "../shell-state";

/**
 * Every navigation of a WebView (links, redirects, `window.open`) goes
 * through the shell's decision (navigation.ts); its side effect (another
 * tab, a browser, an alert) runs once per navigation, and only from the
 * WebView on screen (`guardDecision`). A browser or a system app needs a
 * recent real touch on the WebView, a new window one on its page (from its
 * bridge). A page reached without a load (the dashboard's own router, a
 * redirect the system followed) gets the same decision once shown, and the
 * WebView then leaves it (`onPageReached`).
 */
export function useNavigationPolicy(
  screen: ScreenKey,
  page: {
    open(path: string): void;
    canGoBack(): boolean;
    goBack(): void;
    hasLoaded(): boolean;
    hasRecentTouch(): boolean;
    hasRecentViewTouch(): boolean;
  },
) {
  const [gate] = useState(() => new EffectGate());
  // The page last reported: iOS and Android both report the end of a load more than once.
  const shown = useRef<string | null>(null);
  const context = { origin: BACKEND_ORIGIN, screen: kindOf(screen), tab: tabOf(screen) };

  const guard = (decision: NavigationDecision, recentTouch: boolean) =>
    guardDecision(decision, { visible: isOnScreen(screen), recentTouch });

  const onShouldStartLoadWithRequest = (request: ShouldStartLoadRequest): boolean => {
    const isTopFrame = request.isTopFrame ?? true;
    const decided = decideNavigation(request.url, { ...context, isTopFrame });
    if (decided.action === "load") return true;
    const prompted = page.hasRecentViewTouch();
    const decision = guard(decided, prompted);
    // A tab behind the screen sent to another screen before its first page
    // showed: it starts over once shown.
    const tab = tabOf(screen);
    if (decision !== decided && isTopFrame && tab && !isOnScreen(screen) && !page.hasLoaded()) {
      setTabAside(tab);
    }
    return runNavigationDecision(decision, screen, {
      sideEffects: gate.claim(request.url, request.lockIdentifier),
      prompted,
    });
  };

  const onOpenWindow = (event: WebViewOpenWindowEvent): void => {
    // No window a script opened on its own, or one from a WebView not in use.
    if (!page.hasRecentTouch() || !isOnScreen(screen)) return;
    const url = event.nativeEvent.targetUrl;
    const decision = guard(decideNewWindow(url, context), true);
    if (decision.action === "load") {
      // A page of the dashboard asked for a new window: it opens here.
      const path = pageOfUrl(url, BACKEND_ORIGIN);
      if (path) page.open(path);
      return;
    }
    runNavigationDecision(decision, screen, { sideEffects: gate.claim(url) });
  };

  /** The WebView's navigation state: a page shows once it is no longer loading. */
  const onPageReached = ({ url, loading }: WebViewNavigation): void => {
    if (loading) {
      shown.current = null;
      return;
    }
    if (url === shown.current) return;
    shown.current = url;
    const decided = decideReachedPage(url, context);
    if (!decided) return;
    if (decided.action === "signed-in") {
      signIn(decided.path);
      return;
    }
    const prompted = page.hasRecentViewTouch();
    const decision = guard(decided, prompted);
    const tab = tabOf(screen);
    // A tab behind the screen on a page that is not its own: it starts over once shown.
    if (decision !== decided && tab && !isOnScreen(screen) && setTabAside(tab)) return;
    runNavigationDecision(decision, screen, { sideEffects: true, prompted });
    const leave = leaveReachedPage(decision);
    if (leave === "stay") return;
    if (page.canGoBack()) page.goBack();
    else if (leave === "back-or-root" && tab) page.open(NATIVE_TAB_ROOTS[tab]);
  };

  return { onShouldStartLoadWithRequest, onOpenWindow, onPageReached };
}

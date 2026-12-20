import { useState } from "react";
import type {
  ShouldStartLoadRequest,
  WebViewOpenWindowEvent,
} from "react-native-webview/lib/WebViewTypes";

import { BACKEND_ORIGIN } from "../config";
import { EffectGate } from "../effect-gate";
import {
  type NavigationDecision,
  decideNavigation,
  decideNewWindow,
  guardDecision,
  pageOfUrl,
} from "../navigation";
import { isOnScreen, runNavigationDecision, setTabAside } from "../shell-actions";
import { type ScreenKey, kindOf, tabOf } from "../shell-state";

/**
 * Every navigation of a WebView (links, redirects, `window.open`) goes
 * through the shell's decision (navigation.ts); its side effect (another
 * tab, a browser, an alert) runs once per navigation, and only from the
 * WebView on screen (`guardDecision`). A browser or a system app needs a
 * recent real touch on the WebView, a new window one on its page (from its
 * bridge).
 */
export function useNavigationPolicy(
  screen: ScreenKey,
  page: {
    open(path: string): void;
    hasLoaded(): boolean;
    hasRecentTouch(): boolean;
    hasRecentViewTouch(): boolean;
  },
) {
  const [gate] = useState(() => new EffectGate());
  const context = { origin: BACKEND_ORIGIN, screen: kindOf(screen), tab: tabOf(screen) };

  const guard = (decision: NavigationDecision, recentTouch: boolean) =>
    guardDecision(decision, { visible: isOnScreen(screen), recentTouch });

  const onShouldStartLoadWithRequest = (request: ShouldStartLoadRequest): boolean => {
    const isTopFrame = request.isTopFrame ?? true;
    const decided = decideNavigation(request.url, { ...context, isTopFrame });
    if (decided.action === "load") return true;
    const decision = guard(decided, page.hasRecentViewTouch());
    // A tab behind the screen sent to another screen before its first page
    // showed: it starts over once shown.
    const tab = tabOf(screen);
    if (decision !== decided && isTopFrame && tab && !isOnScreen(screen) && !page.hasLoaded()) {
      setTabAside(tab);
    }
    return runNavigationDecision(decision, screen, {
      sideEffects: gate.claim(request.url, request.lockIdentifier),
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

  return { onShouldStartLoadWithRequest, onOpenWindow };
}

import { useState } from "react";
import type {
  ShouldStartLoadRequest,
  WebViewOpenWindowEvent,
} from "react-native-webview/lib/WebViewTypes";

import { BACKEND_ORIGIN } from "../config";
import { EffectGate } from "../effect-gate";
import { decideNavigation, decideNewWindow, pageOfUrl } from "../navigation";
import { runNavigationDecision } from "../shell-actions";
import { type ScreenKey, kindOf, tabOf } from "../shell-state";

/**
 * Every navigation of a WebView (links, redirects, `window.open`) goes
 * through the shell's decision (navigation.ts); its side effect (another
 * tab, a browser, an alert) runs once per navigation. A new window needs a
 * recent real touch on the WebView (`hasRecentTouch`, from its bridge).
 */
export function useNavigationPolicy(
  screen: ScreenKey,
  open: (path: string) => void,
  hasRecentTouch: () => boolean,
) {
  const [gate] = useState(() => new EffectGate());
  const context = { origin: BACKEND_ORIGIN, screen: kindOf(screen), tab: tabOf(screen) };

  const onShouldStartLoadWithRequest = (request: ShouldStartLoadRequest): boolean => {
    const decision = decideNavigation(request.url, {
      ...context,
      isTopFrame: request.isTopFrame ?? true,
    });
    if (decision.action === "load") return true;
    return runNavigationDecision(decision, screen, {
      sideEffects: gate.claim(request.url, request.lockIdentifier),
    });
  };

  const onOpenWindow = (event: WebViewOpenWindowEvent): void => {
    // No window a script opened on its own, or one from a WebView not in use.
    if (!hasRecentTouch()) return;
    const url = event.nativeEvent.targetUrl;
    const decision = decideNewWindow(url, context);
    if (decision.action === "load") {
      // A page of the dashboard asked for a new window: it opens here.
      const page = pageOfUrl(url, BACKEND_ORIGIN);
      if (page) open(page);
      return;
    }
    runNavigationDecision(decision, screen, { sideEffects: gate.claim(url) });
  };

  return { onShouldStartLoadWithRequest, onOpenWindow };
}

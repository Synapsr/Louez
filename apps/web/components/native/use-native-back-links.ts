"use client";

import { useEffect } from "react";

import { backLinkOf, canTraverseHistory } from "./util.native-back";

/**
 * In the app, a tap on a link back to the page above (`data-native-back`,
 * PageHeaderBack) steps back in the tab's history when there is a page
 * before: the page the person came from shows again, where they left it,
 * with the motion of a step back (use-native-page-motion.ts). With no page
 * before (the page opened from a notification), the link loads its page.
 * Nothing outside the app.
 */
export function useNativeBackLinks(): void {
  useEffect(() => {
    const root = document.documentElement;
    const onClick = (event: MouseEvent) => {
      // A guard on the document (unsaved changes) already held the click.
      if (event.defaultPrevented || event.button !== 0) return;
      const link = backLinkOf(event.target instanceof Element ? event.target : null, {
        origin: window.location.origin,
        modified: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
      });
      if (!link || !canTraverseHistory(window, -1)) return;
      // On <html>, in the capture phase: the router's handler (on the
      // document, as the click bubbles back up) never sees it.
      event.preventDefault();
      event.stopPropagation();
      window.history.back();
    };
    root.addEventListener("click", onClick, { capture: true });
    return () => root.removeEventListener("click", onClick, { capture: true });
  }, []);
}

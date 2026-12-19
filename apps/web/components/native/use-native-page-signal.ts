"use client";

import { useEffect } from "react";

import { usePathname } from "next/navigation";

import { useNativeSession } from "@/hooks/use-native-session";
import { sendShellSignal } from "@/lib/native/bridge";
import { publishNativeSession } from "@/lib/native/session-store";
import type { NativeSessionSummary } from "@/lib/native/session-summary";

import { pageBackground, resolvedTheme } from "./util.native-page";

/** The late title of a client navigation (metadata streams in after the page). */
const TITLE_SETTLE_MS = 500;

/**
 * `page` after the first load and every client navigation, again when the
 * title or the theme changes: the app knows the session, colours its chrome
 * and reloads its other tabs when the user or the store changed. The session
 * is the newest the page said (lib/native/session-store.ts): the document's,
 * or the dashboard's once it renders another store.
 */
export function useNativePageSignal(
  /** The session the root layout read for this document. */
  loaded: NativeSessionSummary,
) {
  const pathname = usePathname();

  useEffect(() => {
    publishNativeSession("document", loaded);
  }, [loaded]);
  const { signedIn, userId, storeId, storeUrl } = useNativeSession() ?? loaded;

  useEffect(() => {
    let last = "";
    const send = () => {
      const params = {
        path: window.location.pathname,
        title: document.title,
        signedIn,
        userId,
        storeId,
        storeUrl,
        theme: resolvedTheme(),
        locale: document.documentElement.lang || "fr",
        background: pageBackground(),
      };
      const key = JSON.stringify(params);
      if (key === last) return;
      last = key;
      sendShellSignal("page", params);
    };

    // Once the new page painted (its header is what sits under the status bar).
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(send);
    });
    const settle = setTimeout(send, TITLE_SETTLE_MS);
    const titleObserver = new MutationObserver(send);
    titleObserver.observe(document.head, { childList: true, subtree: true, characterData: true });
    const themeObserver = new MutationObserver(send);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      titleObserver.disconnect();
      themeObserver.disconnect();
    };
  }, [pathname, signedIn, userId, storeId, storeUrl]);
}

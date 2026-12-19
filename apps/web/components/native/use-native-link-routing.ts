"use client";

import { useEffect } from "react";

import {
  NATIVE_LINK_PASS_ATTRIBUTE,
  downloadFile,
  openExternal,
  rememberBrowserWindowOpen,
} from "@/lib/native/capabilities";
import { routeNativeLink } from "@/lib/native/link-routing";

/**
 * In the app, links that would leave the WebView go where a phone expects
 * them: files to the native preview or share sheet, other sites to the in-app
 * browser. Covers anchors (`download`, `target="_blank"`, file routes) and
 * `window.open`, so no caller has to know about the app.
 */
export function useNativeLinkRouting(onDownloadFailed: () => void) {
  useEffect(() => {
    const origin = window.location.origin;
    const browserOpen = window.open;
    rememberBrowserWindowOpen(browserOpen);

    const handOver = (url: string, filename: string | null) => {
      downloadFile(url, filename ?? undefined).catch(onDownloadFailed);
    };

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      // The browser fallback of downloadFile itself: routing it again would loop.
      if (anchor.hasAttribute(NATIVE_LINK_PASS_ATTRIBUTE)) return;

      const route = routeNativeLink({
        href: anchor.href,
        origin,
        download: anchor.getAttribute("download"),
      });
      if (route.kind === "page") return;
      event.preventDefault();
      if (route.kind === "download") handOver(route.url, route.filename);
      else void openExternal(route.url);
    };

    // A window the page opens: no about:blank tab in a WebView.
    const routedOpen: typeof window.open = (url, target, features) => {
      const href = url?.toString() ?? "";
      const route = href
        ? routeNativeLink({ href, origin, download: null })
        : { kind: "page" as const };
      if (route.kind === "download") {
        handOver(route.url, null);
        return null;
      }
      if (route.kind === "external") {
        void openExternal(route.url);
        return null;
      }
      return browserOpen.call(window, url, target, features);
    };

    document.addEventListener("click", onClick, true);
    window.open = routedOpen;
    return () => {
      document.removeEventListener("click", onClick, true);
      if (window.open === routedOpen) window.open = browserOpen;
    };
  }, [onDownloadFailed]);
}

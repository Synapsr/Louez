"use client";

import { useEffect } from "react";

import { useRouter } from "next/navigation";

import { useQueryClient } from "@tanstack/react-query";

import { subscribeNativeEvents } from "@/lib/native/bridge";
import { downloadFile, isSameOriginDownloadUrl } from "@/lib/native/capabilities";

import { closeTopOverlay, scrollPageToTop } from "./util.native-page";

/** Away longer than this, the page's data may be stale: refetched on return. */
const STALE_AFTER_SECONDS = 60;

/**
 * The app's events: a re-tap of the current tab scrolls to the top, Android
 * back closes the top overlay, a return after a while refreshes the data, and
 * a download the app stopped is fetched here and handed back.
 */
export function useNativeAppEvents(onDownloadFailed: () => void) {
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(
    () =>
      subscribeNativeEvents((event) => {
        switch (event.type) {
          case "tab.reselected":
            scrollPageToTop();
            return;
          case "overlay.close":
            closeTopOverlay();
            return;
          case "app.foreground":
            if (event.awaySeconds > STALE_AFTER_SECONDS) {
              router.refresh();
              void queryClient.invalidateQueries();
            }
            return;
          case "file.download":
            // Only this origin's file routes are fetched with the session's cookies.
            if (isSameOriginDownloadUrl(event.url, window.location.origin)) {
              downloadFile(event.url).catch(onDownloadFailed);
            }
            return;
          case "push.received":
            // The dashboard's polling answers it (components/native/native-dashboard-bridge.tsx).
            return;
        }
      }),
    [onDownloadFailed, queryClient, router],
  );
}

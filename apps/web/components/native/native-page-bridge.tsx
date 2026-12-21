"use client";

import { useCallback } from "react";

import { toastManager } from "@louez/ui";

import type { NativeSessionSummary } from "@/lib/native/session-summary";

import { NativePageMotion } from "./native-page-motion";
import { useNativeAppEvents } from "./use-native-app-events";
import { useNativeBackLinks } from "./use-native-back-links";
import { useNativeChromeSignal } from "./use-native-chrome-signal";
import { useNativeHapticMoments } from "./use-native-haptic-moments";
import { useNativeLinkRouting } from "./use-native-link-routing";
import { useNativeOverlaySignal } from "./use-native-overlay-signal";
import { useNativePageHeader } from "./use-native-page-header";
import { useNativePageSignal } from "./use-native-page-signal";
import { useNativeScrollSignal } from "./use-native-scroll-signal";

interface NativePageBridgeProps {
  /** Null when the root layout could not read it (lib/native/session-summary.server.ts). */
  session: NativeSessionSummary | null;
  /** Translated by the root layout, which has no translation provider of its own. */
  labels: { fileFailed: string };
}

/**
 * The page's side of the Louez app (lib/native/protocol.ts), on the app's own
 * pages only (NativeShellBridge): it reports the page, its chrome, its
 * overlays and its scroll to the app, answers the app's events, and routes
 * files and outside links to the phone, takes its back links back in the
 * tab's history (useNativeBackLinks), keeps a page without the header
 * below the status bar (useNativePageHeader), and slides pages in and out
 * (NativePageMotion). Renders nothing.
 */
export const NativePageBridge = ({ session, labels }: NativePageBridgeProps) => {
  const onDownloadFailed = useCallback(
    () => toastManager.add({ title: labels.fileFailed, type: "error" }),
    [labels.fileFailed],
  );

  useNativePageSignal(session);
  useNativeChromeSignal();
  useNativeOverlaySignal();
  useNativeScrollSignal();
  useNativeAppEvents(onDownloadFailed);
  useNativeLinkRouting(onDownloadFailed);
  useNativeBackLinks();
  useNativeHapticMoments();
  useNativePageHeader();

  return <NativePageMotion />;
};

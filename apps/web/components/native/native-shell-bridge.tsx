"use client";

import { useCallback } from "react";

import { toastManager } from "@louez/ui";

import type { NativeSessionSummary } from "@/lib/native/session-summary";

import { useNativeAppEvents } from "./use-native-app-events";
import { useNativeChromeSignal } from "./use-native-chrome-signal";
import { useNativeHapticMoments } from "./use-native-haptic-moments";
import { useNativeLinkRouting } from "./use-native-link-routing";
import { useNativeOverlaySignal } from "./use-native-overlay-signal";
import { useNativePageSignal } from "./use-native-page-signal";
import { useNativeScrollSignal } from "./use-native-scroll-signal";

interface NativeShellBridgeProps {
  session: NativeSessionSummary;
  /** Translated by the root layout, which has no translation provider of its own. */
  labels: { fileFailed: string };
}

/**
 * The page's side of the Louez app (lib/native/protocol.ts), mounted by the
 * root layout in app mode only: it reports the page, its chrome, its overlays
 * and its scroll to the app, answers the app's events, and routes files and
 * outside links to the phone. Renders nothing.
 */
export const NativeShellBridge = ({ session, labels }: NativeShellBridgeProps) => {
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
  useNativeHapticMoments();

  return null;
};

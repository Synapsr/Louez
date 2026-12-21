"use client";

import { useEffect } from "react";

import { useReservationPolling } from "@/contexts/reservation-polling-context";
import { useStore } from "@/contexts/store-context";
import { useStoreShare } from "@/contexts/store-share-context";
import { sendShellSignal, subscribeNativeEvents } from "@/lib/native/bridge";
import { publishNativeSession } from "@/lib/native/session-store";

import { useNativeAppBadge } from "./use-native-app-badge";
import { useNativePushResync } from "./use-native-push-resync";

interface NativeDashboardBridgeProps {
  userId: string;
  /** `NativeSessionSummary.sessionKey` of the current session. */
  sessionKey: string;
  /** The user belongs to more than one store: the app icon counts them all. */
  multiStore: boolean;
}

/**
 * The dashboard's part of the app bridge, inside its polling and store
 * providers: the store it renders (a client navigation after creating a store
 * or accepting an invitation changes it without a new document), the pending
 * requests for the Reservations tab badge and, over every store, for the app
 * icon once they are read, a fresh read as soon as a notification arrives, and
 * the push token kept on the server. Mounted by the dashboard layout in app
 * mode only.
 */
export const NativeDashboardBridge = ({
  userId,
  sessionKey,
  multiStore,
}: NativeDashboardBridgeProps) => {
  const { pendingCount, lastUpdated, refresh } = useReservationPolling();
  const { storeId } = useStore();
  const { url: storeUrl } = useStoreShare();
  const countsRead = lastUpdated !== null;
  useNativePushResync({ userId, sessionKey });
  useNativeAppBadge({ multiStore, pendingCount, lastUpdated });

  useEffect(() => {
    publishNativeSession("dashboard", { signedIn: true, userId, sessionKey, storeId, storeUrl });
  }, [sessionKey, storeId, storeUrl, userId]);

  useEffect(() => {
    // Before the first answer the count is unknown, not zero.
    if (countsRead) sendShellSignal("badge", { pendingReservations: pendingCount });
  }, [countsRead, pendingCount]);

  useEffect(
    () =>
      subscribeNativeEvents((event) => {
        if (event.type === "push.received") void refresh();
      }),
    [refresh],
  );

  return null;
};

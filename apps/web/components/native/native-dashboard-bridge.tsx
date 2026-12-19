"use client";

import { useEffect } from "react";

import { useReservationPolling } from "@/contexts/reservation-polling-context";
import { sendShellSignal, subscribeNativeEvents } from "@/lib/native/bridge";

import { useNativePushResync } from "./use-native-push-resync";

/**
 * The dashboard's part of the app bridge, inside its polling and store
 * providers: the pending requests for the Reservations tab badge and the app
 * icon once they are read, a fresh read as soon as a notification arrives,
 * and the push token kept on the current store. Mounted by the dashboard
 * layout in app mode only.
 */
export const NativeDashboardBridge = () => {
  const { pendingCount, lastUpdated, refresh } = useReservationPolling();
  const countsRead = lastUpdated !== null;
  useNativePushResync();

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

"use client";

import { useEffect } from "react";

import { useQueryClient } from "@tanstack/react-query";

import { sendShellSignal } from "@/lib/native/bridge";
import { accountQueries } from "@/lib/queries/account.queries";

interface UseNativeAppBadgeOptions {
  /** The user belongs to more than one store. */
  multiStore: boolean;
  /** The pending requests of the store shown (the dashboard's poll). */
  pendingCount: number;
  /** When the poll last answered: null until its first answer. */
  lastUpdated: Date | null;
}

/**
 * The app icon badge counts the pending requests of every store of the
 * account, as a push does. With one store it is the dashboard's own count;
 * with more, each answer of the poll reads the account's count too.
 */
export const useNativeAppBadge = ({
  multiStore,
  pendingCount,
  lastUpdated,
}: UseNativeAppBadgeOptions) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    // Before the first answer the count is unknown, not zero.
    if (lastUpdated === null) return;
    // Sent at each answer, even unchanged: a push may have set the icon since.
    const send = (pendingReservations: number) =>
      sendShellSignal("appBadge", { pendingReservations });
    if (!multiStore) {
      send(pendingCount);
      return;
    }
    let current = true;
    queryClient.fetchQuery(accountQueries.appBadge()).then(
      ({ pendingReservations }) => {
        if (current) send(pendingReservations);
      },
      () => {
        // The icon keeps its last count until the next poll.
      },
    );
    return () => {
      current = false;
    };
  }, [lastUpdated, multiStore, pendingCount, queryClient]);
};

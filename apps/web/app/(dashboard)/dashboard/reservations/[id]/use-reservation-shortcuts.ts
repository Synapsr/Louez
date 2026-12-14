"use client";

import { useMemo, useSyncExternalStore } from "react";
import { detectPlatform, formatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import { usePostHog } from "posthog-js/react";

import {
  keyboardShortcutAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";

/**
 * The reservation page's keys. None meets a global default (⌘K, ⌘⇧K, D, ⌘B,
 * ⌘F, ⌘S) nor starts a global sequence (N R, G R, G A). Each is shown as a
 * `Kbd` where its action is drawn, but J and K: the queue has no row.
 */
const RESERVATION_SHORTCUTS = {
  transition: "Mod+Enter",
  recordPayment: "P",
  edit: "E",
  contract: "C",
  actions: ".",
  next: "J",
  previous: "K",
  history: "H",
} as const;

export type ReservationShortcutId = keyof typeof RESERVATION_SHORTCUTS;

export type ReservationShortcutLabels = Record<ReservationShortcutId, string>;

const subscribeToPlatform = () => () => undefined;
const getServerPlatform = () => "linux" as const;

/** A key pressed inside a dialog, a sheet or an open menu belongs to it. */
const isInsideOverlay = (event: KeyboardEvent) =>
  event.target instanceof Element &&
  event.target.closest('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null;

/**
 * The overlays a key still works in: P records a payment from the payments
 * panel too (`data-ledger-sheet`), where its button shows the key.
 */
const ALLOWED_OVERLAY: Partial<Record<ReservationShortcutId, string>> = {
  recordPayment: "[data-ledger-sheet]",
};

const isBlockedByOverlay = (id: ReservationShortcutId, event: KeyboardEvent) => {
  if (!isInsideOverlay(event)) return false;
  const allowed = ALLOWED_OVERLAY[id];
  return !(allowed && event.target instanceof Element && event.target.closest(allowed));
};

/** One key: its handler, skipped inside an overlay, and the press tracked. */
const useReservationShortcut = (
  id: ReservationShortcutId,
  handler: (() => void) | null,
  enabled: boolean,
) => {
  const posthog = usePostHog();
  useHotkey(
    RESERVATION_SHORTCUTS[id],
    (event) => {
      if (!handler || isBlockedByOverlay(id, event)) return;
      handler();
      posthog.capture(productAnalyticsEvents.keyboardShortcutTriggered, {
        ...keyboardShortcutAnalyticsBaseProperties,
        binding: RESERVATION_SHORTCUTS[id],
        binding_type: "hotkey",
        shortcut_id: `reservation.${id}`,
      });
    },
    { enabled: enabled && handler !== null, ignoreInputs: true },
  );
};

/**
 * Binds the page's keys while it is mounted, through the app's hotkeys (typing
 * in a field never triggers them), each press tracked as the global shortcuts
 * are. A null handler leaves its key free. Returns each key's label.
 */
export const useReservationShortcuts = (
  handlers: Record<ReservationShortcutId, (() => void) | null>,
  enabled = true,
): ReservationShortcutLabels => {
  const platform = useSyncExternalStore(subscribeToPlatform, detectPlatform, getServerPlatform);

  useReservationShortcut("transition", handlers.transition, enabled);
  useReservationShortcut("recordPayment", handlers.recordPayment, enabled);
  useReservationShortcut("edit", handlers.edit, enabled);
  useReservationShortcut("contract", handlers.contract, enabled);
  useReservationShortcut("actions", handlers.actions, enabled);
  useReservationShortcut("next", handlers.next, enabled);
  useReservationShortcut("previous", handlers.previous, enabled);
  useReservationShortcut("history", handlers.history, enabled);

  return useMemo(
    () =>
      Object.fromEntries(
        Object.entries(RESERVATION_SHORTCUTS).map(([id, value]) => [
          id,
          formatForDisplay(value, { platform }),
        ]),
      ) as ReservationShortcutLabels,
    [platform],
  );
};

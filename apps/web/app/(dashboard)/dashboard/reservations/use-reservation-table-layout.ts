"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

import type { ReservationListSettings } from "@louez/types";
import { isSameReservationListSettings } from "@louez/validations";

import {
  currentStoreDefault,
  followsSavedDefault,
  readReservationTableLayout,
  reservationTableLayoutKey,
  type SavedStoreDefault,
} from "./util.reservation-table-layout";

const listeners = new Set<() => void>();

const subscribe = (onChange: () => void) => {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
};

const readStorage = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // Storage can be blocked (private mode, strict settings): the store's default stands.
    return null;
  }
};

/** Before the browser's storage is read: the server and the hydrating render. */
const notReadYet = () => undefined;

/**
 * The reservation table's columns for a member: their own layout on this
 * browser (`reservationTableLayoutKey`: per member and store), else the
 * store's default. `layout` is undefined on the server and until the storage
 * is read, so the table never shows another layout first. A layout set back
 * to the store's default leaves the storage, and follows the default again.
 */
export const useReservationTableLayout = ({
  userId,
  storeId,
  storeDefault: serverDefault,
}: {
  userId: string;
  storeId: string;
  /** The store's default as the server last read it. */
  storeDefault: ReservationListSettings;
}) => {
  const key = reservationTableLayoutKey(userId, storeId);
  // A default saved from this page, until the server reads another one.
  const [saved, setSaved] = useState<SavedStoreDefault | null>(null);
  const storeDefault = currentStoreDefault(storeId, serverDefault, saved);
  const raw = useSyncExternalStore(subscribe, () => readStorage(key), notReadYet);
  const layout = raw === undefined ? undefined : readReservationTableLayout(raw, storeDefault);

  const keep = useCallback(
    (next: ReservationListSettings | null, nextDefault: ReservationListSettings) => {
      try {
        if (next === null || isSameReservationListSettings(next, nextDefault)) {
          window.localStorage.removeItem(key);
        } else {
          window.localStorage.setItem(key, JSON.stringify(next));
        }
      } catch {
        // Not kept: the table shows the store's default.
      }
      for (const listener of listeners) listener();
    },
    [key],
  );

  return {
    layout,
    storeDefault,
    /** Whether the member's layout differs from the store's default. */
    isOwnLayout: layout !== undefined && !isSameReservationListSettings(layout, storeDefault),
    setLayout: (next: ReservationListSettings) => keep(next, storeDefault),
    /** Back to the store's default. */
    resetLayout: () => keep(null, storeDefault),
    /**
     * The store's new default, just saved: the layout saved follows it from
     * now on. One the member changed while it was saved stays theirs.
     */
    adoptStoreDefault: (settings: ReservationListSettings) => {
      setSaved({ storeId, replaced: serverDefault, settings });
      if (followsSavedDefault(readStorage(key), settings)) keep(null, settings);
    },
  };
};

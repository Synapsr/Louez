"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import { parseCollapsedSections } from "../utils/util.product-sections";

const listeners = new Set<() => void>();

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // Storage can be blocked (private mode, strict settings): every section opens.
    return null;
  }
};

/**
 * The sections of the grouped products list the person folded, per store, on
 * this browser. The server and the first render show them all open.
 */
export const useCollapsedSections = (storeId: string) => {
  const key = `louez:products:collapsed-sections:${storeId}`;
  const subscribe = useCallback((onChange: () => void) => {
    listeners.add(onChange);
    window.addEventListener("storage", onChange);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("storage", onChange);
    };
  }, []);
  const stored = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const collapsed = useMemo(() => parseCollapsedSections(stored), [stored]);

  const setCollapsed = useCallback(
    (next: string[]) => {
      try {
        if (next.length === 0) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Not kept: the next visit opens every section again.
      }
      for (const listener of listeners) listener();
    },
    [key],
  );

  return [collapsed, setCollapsed] as const;
};

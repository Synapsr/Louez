'use client';

import { useEffect, useSyncExternalStore } from 'react';

/**
 * Tiny external store, like `use-save-bar`, for the pages whose own bottom bar
 * replaces the phone's tab bar (the new reservation's actions): while such a
 * page is on screen, the tab bar steps aside instead of stacking under it.
 * Counted, so two pages overlapping during a navigation never bring it back early.
 */
let hidingPages = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Hides the mobile tab bar while the calling page is shown (effects stop when it is left). */
export function useHideMobileTabBar(active = true): void {
  useEffect(() => {
    if (!active) return;

    hidingPages += 1;
    emit();
    return () => {
      hidingPages -= 1;
      emit();
    };
  }, [active]);
}

export function useMobileTabBarHidden(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => hidingPages > 0,
    () => false,
  );
}

/**
 * The shell's live state (shell-state.ts holds every change it can go
 * through) and the hook components read it with.
 */
import { useSyncExternalStore } from "react";

import { type ShellState, initialShellState } from "./shell-state";

let state: ShellState = initialShellState();
const listeners = new Set<() => void>();

export const shellStore = {
  get: (): ShellState => state,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  update(change: (current: ShellState) => ShellState): void {
    const next = change(state);
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener();
  },
};

/**
 * A slice of the state; the component renders again when it changes. The
 * selector must return a value of the state (or a primitive), never a new
 * object.
 */
export function useShell<T>(select: (current: ShellState) => T): T {
  return useSyncExternalStore(shellStore.subscribe, () => select(shellStore.get()));
}

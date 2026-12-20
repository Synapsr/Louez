"use client";

import { useSyncExternalStore } from "react";

// One observer for the whole board: every live value re-reads when the
// revision moves. The Graphical editor writes its live theme into
// `<style data-graphical-installed-theme>` in <head> (dev reloads add
// stylesheets there too); next-themes toggles `.dark` and LagonThemeRoot
// `.theme-lagon` on <html>, where the editor may also set inline variables;
// the dev status switcher sets `data-statuts` there.

let revision = 0;
let frame = 0;
let observer: MutationObserver | null = null;
const listeners = new Set<() => void>();

const notify = () => {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    revision += 1;
    for (const listener of listeners) listener();
  });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  if (!observer) {
    observer = new MutationObserver(notify);
    observer.observe(document.head, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true,
    });
    observer.observe(document.documentElement, {
      attributeFilter: ["class", "style", "data-statuts"],
      attributes: true,
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    observer?.disconnect();
    observer = null;
    cancelAnimationFrame(frame);
    frame = 0;
  };
};

const getRevision = () => revision;
const getServerRevision = () => 0;

/** A number that changes whenever the theme's stylesheets or the root's classes change. */
export const useThemeRevision = () =>
  useSyncExternalStore(subscribe, getRevision, getServerRevision);

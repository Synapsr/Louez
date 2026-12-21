"use client";

import { useEffect, useLayoutEffect } from "react";

import { usePathname } from "next/navigation";

import type { NativePlatform } from "@/lib/native/protocol";

import {
  HISTORY_COMMIT_TIMEOUT_MS,
  HISTORY_INTENT_MS,
  PAGE_MOTION_ATTRIBUTE,
  PAGE_MOTION_CLEAR_MS,
  type PageMotion,
  type PageMotionIntent,
  TAP_BEFORE_HISTORY_MS,
  TAP_INTENT_MS,
  pageMotion,
  tapIntent,
} from "./util.native-page-motion";

/**
 * Outside React on purpose: a tap or a history step is noted before the
 * router's transition starts, and the render of the page it commits reads it.
 */
const tracker: {
  committedPath: string | null;
  /** The motion the committed page came with: a later render of it keeps it. */
  committedMotion: PageMotion | null;
  /** The sentinel's key: a new one only for a tap's motion (NativePageMotion). */
  committedKey: number;
  intent: PageMotionIntent | null;
  lastTapAt: number;
  expiry: ReturnType<typeof setTimeout> | undefined;
  /** A held history step waits for its page to commit. */
  onCommit: (() => void) | null;
} = {
  committedPath: null,
  committedMotion: null,
  committedKey: 0,
  intent: null,
  lastTapAt: Number.NEGATIVE_INFINITY,
  expiry: undefined,
  onCommit: null,
};

function remember(intent: PageMotionIntent, ms: number): void {
  tracker.intent = intent;
  clearTimeout(tracker.expiry);
  tracker.expiry = setTimeout(() => {
    tracker.intent = null;
  }, ms);
}

/**
 * React commits a history step at once, in the `popstate` event, and never
 * as a view transition. To slide it, the step is held: the screen as it is
 * gets captured, then the same `popstate` goes to the router and every other
 * listener, and the view transition waits for the page it commits.
 */
function slideHistoryStep(event: PopStateEvent, replay: (event: PopStateEvent) => void): boolean {
  if (typeof document.startViewTransition !== "function") return false;
  event.stopImmediatePropagation();
  const again = new PopStateEvent("popstate", { state: event.state });
  try {
    document.startViewTransition(
      () =>
        new Promise<void>((resolve) => {
          const done = () => {
            clearTimeout(timer);
            tracker.onCommit = null;
            resolve();
          };
          const timer = setTimeout(done, HISTORY_COMMIT_TIMEOUT_MS);
          tracker.onCommit = done;
          replay(again);
        }),
    );
  } catch {
    replay(again);
  }
  return true;
}

export interface NativePageMotionState {
  motion: PageMotion | null;
  /** Changes when a tap's navigation should run as a view transition. */
  transitionKey: number;
}

/**
 * The motion of the page the router commits now (util.native-page-motion.ts),
 * and `<html data-native-page-motion>` while it plays, which picks its
 * keyframes (app/styles/native-app.css).
 */
export function useNativePageMotion(platform: NativePlatform): NativePageMotionState {
  const pathname = usePathname();

  useEffect(() => {
    let replaying = false;
    const replay = (event: PopStateEvent) => {
      replaying = true;
      try {
        window.dispatchEvent(event);
      } finally {
        replaying = false;
      }
    };
    const onClick = (event: MouseEvent) => {
      if (!event.isTrusted) return;
      tracker.lastTapAt = event.timeStamp;
      remember(tapIntent(event.target instanceof Element ? event.target : null), TAP_INTENT_MS);
    };
    const onPopState = (event: PopStateEvent) => {
      if (replaying) return;
      const afterTap = event.timeStamp - tracker.lastTapAt <= TAP_BEFORE_HISTORY_MS;
      const intent: PageMotionIntent = { kind: "history", afterTap };
      remember(intent, HISTORY_INTENT_MS);
      const motion = pageMotion({
        from: tracker.committedPath,
        to: location.pathname,
        intent,
        platform,
      });
      if (motion) slideHistoryStep(event, replay);
    };
    // Capture: noted (or held) before the router's own handlers see it.
    window.addEventListener("click", onClick, { capture: true, passive: true });
    window.addEventListener("popstate", onPopState, { capture: true });
    return () => {
      window.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("popstate", onPopState, { capture: true });
      clearTimeout(tracker.expiry);
      tracker.intent = null;
    };
  }, [platform]);

  const fresh = tracker.committedPath !== pathname;
  const motion = fresh
    ? pageMotion({ from: tracker.committedPath, to: pathname, intent: tracker.intent, platform })
    : tracker.committedMotion;
  const transitionKey =
    fresh && motion && tracker.intent?.kind === "tap"
      ? tracker.committedKey + 1
      : tracker.committedKey;

  // Runs inside the view transition's update, before its pseudo-elements get
  // their styles: the attribute is there when the motion starts.
  useLayoutEffect(() => {
    tracker.committedPath = pathname;
    tracker.committedMotion = motion;
    tracker.committedKey = transitionKey;
    if (!motion) {
      tracker.onCommit?.();
      return undefined;
    }
    tracker.intent = null;
    const root = document.documentElement;
    root.setAttribute(PAGE_MOTION_ATTRIBUTE, motion);
    // React leaves the root snapshot out of its view transitions unless the
    // root names itself: the page is what moves here.
    root.style.setProperty("view-transition-name", "root");
    tracker.onCommit?.();
    const clear = () => {
      root.removeAttribute(PAGE_MOTION_ATTRIBUTE);
      root.style.removeProperty("view-transition-name");
    };
    const timer = setTimeout(clear, PAGE_MOTION_CLEAR_MS);
    return () => {
      clearTimeout(timer);
      clear();
    };
  }, [pathname, motion, transitionKey]);

  return { motion, transitionKey };
}

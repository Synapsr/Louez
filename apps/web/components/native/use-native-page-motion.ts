"use client";

import { useEffect, useLayoutEffect } from "react";

import { usePathname } from "next/navigation";

import type { NativePlatform } from "@/lib/native/protocol";

import {
  EXPLICIT_HISTORY_MS,
  HISTORY_INTENT_MS,
  PAGE_MOTION_ATTRIBUTE,
  PAGE_MOTION_CLEAR_MS,
  type PageMotion,
  type PageMotionIntent,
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
  expiry: ReturnType<typeof setTimeout> | undefined;
  /** Until when a `popstate` comes from the page's own `history.back()` (performance.now()). */
  explicitHistoryUntil: number;
  /** Until when the last motion plays: a new one restarts its animation. */
  playingUntil: number;
} = {
  committedPath: null,
  committedMotion: null,
  committedKey: 0,
  intent: null,
  expiry: undefined,
  explicitHistoryUntil: Number.NEGATIVE_INFINITY,
  playingUntil: Number.NEGATIVE_INFINITY,
};

function remember(intent: PageMotionIntent, ms: number): void {
  tracker.intent = intent;
  clearTimeout(tracker.expiry);
  tracker.expiry = setTimeout(() => {
    tracker.intent = null;
  }, ms);
}

/**
 * Notes the page's own steps in the history (an in-page back button, through
 * `router.back()`), which an iOS edge swipe never makes: the WebView steps
 * back by itself. The history keeps its methods and their result.
 */
function watchExplicitHistory(): () => void {
  const history = window.history;
  const { back, forward, go } = history;
  const mark = () => {
    tracker.explicitHistoryUntil = performance.now() + EXPLICIT_HISTORY_MS;
  };
  const ownBack: History["back"] = () => {
    mark();
    back.call(history);
  };
  const ownForward: History["forward"] = () => {
    mark();
    forward.call(history);
  };
  const ownGo: History["go"] = (delta) => {
    // `go()` and `go(0)` reload the page: no step to slide.
    if (delta) mark();
    go.call(history, delta);
  };
  history.back = ownBack;
  history.forward = ownForward;
  history.go = ownGo;
  return () => {
    // Another script may have wrapped them since: theirs stays.
    if (history.back === ownBack) history.back = back;
    if (history.forward === ownForward) history.forward = forward;
    if (history.go === ownGo) history.go = go;
  };
}

/** The page under the dashboard's header, or the whole page without one. */
const MOTION_SURFACE = "[data-dashboard-content]";

export interface NativePageMotionState {
  motion: PageMotion | null;
  /** Changes when a tap's navigation should run as a view transition. */
  transitionKey: number;
}

/**
 * The motion of the page the router commits now (util.native-page-motion.ts),
 * and `<html data-native-page-motion>` while it plays, which picks its
 * keyframes (app/styles/native-app.css). It only listens: every click and
 * every `popstate` reaches the router and the other listeners as it came.
 */
export function useNativePageMotion(platform: NativePlatform): NativePageMotionState {
  const pathname = usePathname();

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!event.isTrusted || event.defaultPrevented || event.button !== 0) return;
      const intent = tapIntent(event.target instanceof Element ? event.target : null, {
        origin: window.location.origin,
        modified: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
      });
      if (intent) remember(intent, TAP_INTENT_MS);
    };
    const onPopState = () => {
      const explicit = performance.now() <= tracker.explicitHistoryUntil;
      tracker.explicitHistoryUntil = Number.NEGATIVE_INFINITY;
      remember({ kind: "history", to: window.location.pathname, explicit }, HISTORY_INTENT_MS);
    };
    const unwatch = watchExplicitHistory();
    // Capture: noted before the router's own handlers run, never stopped.
    window.addEventListener("click", onClick, { capture: true, passive: true });
    window.addEventListener("popstate", onPopState, { capture: true, passive: true });
    return () => {
      unwatch();
      window.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("popstate", onPopState, { capture: true });
      clearTimeout(tracker.expiry);
      tracker.intent = null;
    };
  }, []);

  const fresh = tracker.committedPath !== pathname;
  const motion = fresh
    ? pageMotion({ from: tracker.committedPath, to: pathname, intent: tracker.intent, platform })
    : tracker.committedMotion;
  const transitionKey =
    fresh && (motion === "push" || motion === "pop")
      ? tracker.committedKey + 1
      : tracker.committedKey;

  // Runs inside a view transition's update, before its pseudo-elements get
  // their styles, and before the first paint of a page a history step
  // committed: the attribute is there when the motion starts.
  useLayoutEffect(() => {
    tracker.committedPath = pathname;
    tracker.committedMotion = motion;
    tracker.committedKey = transitionKey;
    // The intent led to this page, or elsewhere: either way it is spent.
    tracker.intent = null;
    if (!motion) return undefined;
    const root = document.documentElement;
    // The cleanup of the motion before just took the attribute away: the
    // style is read once without it, so the same animation starts over.
    if (performance.now() < tracker.playingUntil) {
      void (document.querySelector(MOTION_SURFACE) ?? document.body).getBoundingClientRect();
    }
    tracker.playingUntil = performance.now() + PAGE_MOTION_CLEAR_MS;
    root.setAttribute(PAGE_MOTION_ATTRIBUTE, motion);
    // React leaves the root snapshot out of its view transitions unless the
    // root names itself: the page is what moves on a tap.
    if (motion !== "return") root.style.setProperty("view-transition-name", "root");
    const clear = () => {
      root.removeAttribute(PAGE_MOTION_ATTRIBUTE);
      root.style.removeProperty("view-transition-name");
    };
    const timer = setTimeout(() => {
      tracker.playingUntil = Number.NEGATIVE_INFINITY;
      clear();
    }, PAGE_MOTION_CLEAR_MS);
    return () => {
      clearTimeout(timer);
      clear();
    };
  }, [pathname, motion, transitionKey]);

  return { motion, transitionKey };
}

"use client";

import { useEffect, useLayoutEffect } from "react";

import { usePathname } from "next/navigation";

import type { NativePlatform } from "@/lib/native/protocol";

import {
  EXPLICIT_HISTORY_MS,
  HISTORY_INTENT_MS,
  PAGE_MOTION_ATTRIBUTE,
  PAGE_MOTION_CLEAR_MS,
  PAGE_MOTION_FRAME_ATTRIBUTE,
  PAGE_MOTION_STEADY_ATTRIBUTE,
  PAGE_MOTION_SURFACE_ATTRIBUTE,
  type PageMotion,
  type PageMotionIntent,
  TAP_INTENT_MS,
  pageMotion,
  pageMotionSurface,
  tapIntent,
} from "./util.native-page-motion";

/**
 * Outside React on purpose: a tap or a history step is noted before the
 * router's transition starts, and the render of the page it commits reads it.
 */
const tracker: {
  /** The hook is mounted: the app's pages listen. */
  listening: boolean;
  committedPath: string | null;
  /** The motion the committed page came with: a later render of it keeps it. */
  committedMotion: PageMotion | null;
  intent: PageMotionIntent | null;
  expiry: ReturnType<typeof setTimeout> | undefined;
  /** Until when a `popstate` comes from the page's own `history.back()` (performance.now()). */
  explicitHistoryUntil: number;
  /** Until when the last motion plays: a new one restarts its animation. */
  playingUntil: number;
} = {
  listening: false,
  committedPath: null,
  committedMotion: null,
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

const linkTapIntent = (target: Element | null, modified: boolean): PageMotionIntent | null =>
  tapIntent(target, { origin: window.location.origin, modified });

/**
 * A link whose click a guard held (hooks/use-leave-guard.tsx: « unsaved
 * changes ») and then let through by `router.push`: its page slides in as
 * the tap's would have. Nothing outside the app.
 */
export function notePageMotionTap(link: Element): void {
  if (!tracker.listening) return;
  const intent = linkTapIntent(link, false);
  if (intent) remember(intent, TAP_INTENT_MS);
}

/**
 * Whether a step of `delta` in the history surely lands on a page of this
 * document, so a `popstate` will follow. Without the Navigation API, a step
 * forward is never counted: the newest entry cannot be told from the others
 * (a `forward()` there goes nowhere, and a swipe soon after would play twice),
 * and the dashboard has no forward button. A step back goes somewhere unless
 * the history has a single entry.
 */
function canTraverse(delta: number): boolean {
  // The Navigation API, where the WebView has it (Android's, recent iOS).
  const navigation: Navigation | undefined = window.navigation;
  const index = navigation?.currentEntry?.index;
  if (!navigation || index === undefined || index < 0) {
    return delta < 0 && window.history.length > 1;
  }
  const target = index + delta;
  return target >= 0 && target < navigation.entries().length;
}

/**
 * Notes the page's own steps in the history (an in-page back button, through
 * `router.back()`), which an iOS edge swipe never makes: the WebView steps
 * back by itself. A step that goes nowhere (the end of the history) is not
 * noted, nor kept long: a swipe soon after would not count as the page's.
 * The history keeps its methods and their result.
 */
function watchExplicitHistory(): () => void {
  const history = window.history;
  const { back, forward, go } = history;
  const mark = (delta: number) => {
    if (canTraverse(delta)) tracker.explicitHistoryUntil = performance.now() + EXPLICIT_HISTORY_MS;
  };
  const ownBack: History["back"] = () => {
    mark(-1);
    back.call(history);
  };
  const ownForward: History["forward"] = () => {
    mark(1);
    forward.call(history);
  };
  const ownGo: History["go"] = (delta) => {
    // `go()` and `go(0)` reload the page: no step to slide.
    if (delta) mark(delta);
    go.call(history, delta);
  };
  history.back = ownBack;
  history.forward = ownForward;
  history.go = ownGo;
  return () => {
    tracker.explicitHistoryUntil = Number.NEGATIVE_INFINITY;
    // Another script may have wrapped them since: theirs stays.
    if (history.back === ownBack) history.back = back;
    if (history.forward === ownForward) history.forward = forward;
    if (history.go === ownGo) history.go = go;
  };
}

/** Whether this WebView animates a registered custom property (CSS `@property`). */
const animatesRegisteredProperties = () =>
  typeof CSS !== "undefined" && typeof CSS.registerProperty === "function";

/**
 * Marks what shows of the page the router just committed (pageMotionSurface)
 * for the motion's style. Returns what takes the marks away again.
 */
function markMotionSurface(): () => void {
  const { frames, surfaces } = pageMotionSurface(document);
  const marked: Array<[Element, string]> = [
    ...frames.map((frame): [Element, string] => [frame, PAGE_MOTION_FRAME_ATTRIBUTE]),
    ...surfaces.map((surface): [Element, string] => [surface, PAGE_MOTION_SURFACE_ATTRIBUTE]),
  ];
  if (animatesRegisteredProperties()) {
    marked.push([document.documentElement, PAGE_MOTION_STEADY_ATTRIBUTE]);
  }
  for (const [element, attribute] of marked) element.setAttribute(attribute, "");
  return () => {
    for (const [element, attribute] of marked) element.removeAttribute(attribute);
  };
}

/**
 * The motion of the page the router commits now (util.native-page-motion.ts),
 * and `<html data-native-page-motion>` while it plays, which animates the
 * page itself, live (app/styles/native-app.css): a tap during the motion
 * lands on what it shows. It only listens: every click and every `popstate`
 * reaches the router and the other listeners as it came.
 */
export function useNativePageMotion(platform: NativePlatform): PageMotion | null {
  const pathname = usePathname();

  useEffect(() => {
    const root = document.documentElement;
    const onClick = (event: MouseEvent) => {
      // A guard on the document (unsaved changes) that held the click stopped
      // it before here, or took its default: no page follows from it.
      if (!event.isTrusted || event.defaultPrevented || event.button !== 0) return;
      const intent = linkTapIntent(
        event.target instanceof Element ? event.target : null,
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey,
      );
      if (intent) remember(intent, TAP_INTENT_MS);
    };
    const onPopState = () => {
      const explicit = performance.now() <= tracker.explicitHistoryUntil;
      tracker.explicitHistoryUntil = Number.NEGATIVE_INFINITY;
      remember({ kind: "history", to: window.location.pathname, explicit }, HISTORY_INTENT_MS);
    };
    const unwatch = watchExplicitHistory();
    tracker.listening = true;
    // Capture, on <html>: after the document's own capture listeners (the
    // leave guard), before the router's handlers (React's, on the document,
    // as the click bubbles back up). Never stopped.
    root.addEventListener("click", onClick, { capture: true, passive: true });
    window.addEventListener("popstate", onPopState, { capture: true, passive: true });
    return () => {
      tracker.listening = false;
      unwatch();
      root.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("popstate", onPopState, { capture: true });
      clearTimeout(tracker.expiry);
      tracker.intent = null;
    };
  }, []);

  const fresh = tracker.committedPath !== pathname;
  const motion = fresh
    ? pageMotion({ from: tracker.committedPath, to: pathname, intent: tracker.intent, platform })
    : tracker.committedMotion;

  // Runs before the first paint of the page the router committed: the
  // attribute is there when it first shows, so it starts from its first frame.
  useLayoutEffect(() => {
    tracker.committedPath = pathname;
    tracker.committedMotion = motion;
    // The intent led to this page, or elsewhere: either way it is spent.
    tracker.intent = null;
    if (!motion) return undefined;
    const root = document.documentElement;
    // The cleanup of the motion before just took the attribute away: the
    // style is read once without it, so the animation starts over.
    if (performance.now() < tracker.playingUntil) void document.body.getBoundingClientRect();
    // Picked now, once the router committed: what shows is the page it leads to.
    const unmark = markMotionSurface();
    tracker.playingUntil = performance.now() + PAGE_MOTION_CLEAR_MS;
    root.setAttribute(PAGE_MOTION_ATTRIBUTE, motion);
    const clear = () => {
      root.removeAttribute(PAGE_MOTION_ATTRIBUTE);
      unmark();
    };
    const timer = setTimeout(() => {
      tracker.playingUntil = Number.NEGATIVE_INFINITY;
      clear();
    }, PAGE_MOTION_CLEAR_MS);
    return () => {
      clearTimeout(timer);
      clear();
    };
  }, [pathname, motion]);

  return motion;
}

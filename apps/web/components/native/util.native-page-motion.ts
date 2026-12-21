import type { NativePlatform } from "@/lib/native/protocol";

/**
 * How a page of the app comes on screen after a client-side navigation:
 * pushed in from the trailing edge (deeper), or popped back from the leading
 * edge (up, or back in the history). Pure, so it is tested without a page.
 */
export type PageMotion = "push" | "pop";

/** What led to the navigation the router is about to commit. */
export type PageMotionIntent =
  /** A tap in the page. `quiet`: on a tab strip or a segmented control, which swaps content in place. */
  | { kind: "tap"; quiet: boolean }
  /** Back or forward in the history. `afterTap`: an in-page back button just ran it. */
  | { kind: "history"; afterTap: boolean };

/** `<html data-native-page-motion="push|pop">` while the motion plays (app/styles/native-app.css). */
export const PAGE_MOTION_ATTRIBUTE = "data-native-page-motion";

/** How long a tap may lead to a navigation (the page may fetch, or save first). */
export const TAP_INTENT_MS = 4000;
/** How long a history step may take to commit. */
export const HISTORY_INTENT_MS = 1000;
/** Longest a held history step waits for the router to commit its page. */
export const HISTORY_COMMIT_TIMEOUT_MS = 400;
/** A history step this soon after a tap came from an in-page back button. */
export const TAP_BEFORE_HISTORY_MS = 800;
/** Longer than the longest motion: the attribute then goes. */
export const PAGE_MOTION_CLEAR_MS = 700;

/** Controls that swap content in place: no page motion from them. */
const QUIET_SURFACES =
  '[role="tablist"], [data-slot="tabs-list"], [data-slot="segmented-control"], [data-slot="toggle-group"]';

const under = (path: string, root: string): boolean =>
  root === "/" ? path.startsWith("/") : path.startsWith(`${root}/`);

/** The intent of a tap on `target`. */
export function tapIntent(target: Element | null): PageMotionIntent {
  return { kind: "tap", quiet: target?.closest(QUIET_SURFACES) != null };
}

/**
 * The motion of a navigation from `from` to `to`, or none: the same page (a
 * filter in the query), nothing the user did (a redirect), a tab strip, or a
 * history step on iOS that no tap ran: the WebView's edge swipe already
 * slid the page back, a second slide would play it twice.
 */
export function pageMotion({
  from,
  to,
  intent,
  platform,
}: {
  from: string | null;
  to: string;
  intent: PageMotionIntent | null;
  platform: NativePlatform;
}): PageMotion | null {
  if (from === null || from === to || intent === null) return null;
  if (intent.kind === "history") {
    return platform === "ios" && !intent.afterTap ? null : "pop";
  }
  if (intent.quiet) return null;
  // A link up to a parent page goes back, any other one goes deeper.
  return under(from, to) ? "pop" : "push";
}

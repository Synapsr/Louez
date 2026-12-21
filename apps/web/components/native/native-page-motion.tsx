/// <reference types="react/canary" />
"use client";

import { ViewTransition, useContext } from "react";

import { NativeAppContextValue } from "./native-app-provider";
import { useNativePageMotion } from "./use-native-page-motion";

/** The sentinel's own snapshot is hidden (app/styles/native-app.css): only the page moves. */
const MOTION_CLASS = "native-page-motion";

/**
 * Pages slide in and out as an app's do, in the app only. The router commits
 * a tapped link in a transition; this one-pixel sentinel enters with the new
 * page (a new key, only when the page should move: any mount of a
 * `<ViewTransition>` starts one), which makes React run the commit as a view
 * transition, and the page itself moves as the document's root snapshot (a
 * screen-sized image, the scroll position kept). Where the WebView has no
 * view transitions, a tapped page changes as before. A history step is never
 * a view transition: its page enters by a CSS animation once committed
 * (use-native-page-motion.ts). No page is wrapped or remounted for it.
 */
export const NativePageMotion = () => {
  const { platform } = useContext(NativeAppContextValue);
  const { motion, transitionKey } = useNativePageMotion(platform ?? "ios");

  // A React without the component (the unit tests' copy): nothing to run.
  if (ViewTransition === undefined || platform === null) return null;

  return (
    <ViewTransition
      key={transitionKey}
      enter={motion === "push" || motion === "pop" ? MOTION_CLASS : "none"}
      exit="none"
      update="none"
      share="none"
      default="none"
    >
      <span
        aria-hidden
        data-native-page-motion-sentinel
        className="pointer-events-none fixed top-0 left-0 size-px opacity-0"
      />
    </ViewTransition>
  );
};

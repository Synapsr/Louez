"use client";

import { useLayoutEffect } from "react";

import {
  PAGE_HEADER_HIDDEN_ATTRIBUTE,
  followDashboardHeader,
  hidesDashboardHeader,
} from "./util.native-page-motion";

/**
 * Says on `<html>` when the page that shows has no dashboard header although
 * the document holds one, hidden behind it (an Activity boundary: /privacy
 * reached from the dashboard). The style then keeps that page below the
 * status bar (app/styles/native-app.css), as it does a page loaded on its
 * own. Follows the header as it shows or hides, not one reading: a header
 * that streams in after the bridge read the page (right after sign-in) must
 * take the mark off, or the body and the header both make room for the
 * status bar. Nothing outside the app.
 */
export function useNativePageHeader(): void {
  // Before the first paint of the page, and before the paint that follows
  // each change: a mutation's observer runs before the browser paints, so a
  // page never shows under the status bar, nor pushed down a frame too long.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const mark = () =>
      root.toggleAttribute(PAGE_HEADER_HIDDEN_ATTRIBUTE, hidesDashboardHeader(document));
    mark();
    const stop = followDashboardHeader(document, mark);
    return () => {
      stop();
      root.removeAttribute(PAGE_HEADER_HIDDEN_ATTRIBUTE);
    };
  }, []);
}

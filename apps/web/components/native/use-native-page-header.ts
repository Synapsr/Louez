"use client";

import { useLayoutEffect } from "react";

import { usePathname } from "next/navigation";

import { PAGE_HEADER_HIDDEN_ATTRIBUTE, hidesDashboardHeader } from "./util.native-page-motion";

/**
 * Says on `<html>` when the page the router committed has no dashboard
 * header although the document holds one, hidden behind it (an Activity
 * boundary: /privacy reached from the dashboard). The style then keeps that
 * page below the status bar (app/styles/native-app.css), as it does a page
 * loaded on its own. Read when the router commits, among what shows, as the
 * page motion picks what moves. Nothing outside the app.
 */
export function useNativePageHeader(): void {
  const pathname = usePathname();

  // Before the first paint of the committed page: it never shows under the
  // status bar, nor pushed down a frame too long.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute(PAGE_HEADER_HIDDEN_ATTRIBUTE, hidesDashboardHeader(document));
  }, [pathname]);

  useLayoutEffect(
    () => () => document.documentElement.removeAttribute(PAGE_HEADER_HIDDEN_ATTRIBUTE),
    [],
  );
}

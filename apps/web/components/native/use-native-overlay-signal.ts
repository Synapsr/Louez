"use client";

import { useEffect } from "react";

import { sendShellSignal, subscribeNativeEvents } from "@/lib/native/bridge";

import { hasOpenOverlay } from "./util.native-page";

/**
 * `overlay`: whether a dialog, sheet, drawer, menu or popover is open, read
 * from the Base UI popups in the DOM (they carry `data-open`), so every
 * overlay counts without each one reporting itself. A page the router leaves
 * or brings back is only hidden or shown (an inline `display`), its popups
 * untouched: `style` and `hidden` changes are read again too.
 *
 * `open` is what the app believes. On `overlay.close` the app sets it to
 * false without waiting (apps/mobile use-android-back.ts) while the page
 * closes only the top overlay: one opened from another (a report from a
 * sheet) leaves its parent open. So the page takes the app's word, then
 * reads the DOM once the close has settled and says so when one is left.
 */
export function useNativeOverlaySignal() {
  useEffect(() => {
    let open = hasOpenOverlay();
    let frame = 0;
    sendShellSignal("overlay", { open });

    const check = () => {
      frame = 0;
      const next = hasOpenOverlay();
      if (next === open) return;
      open = next;
      sendShellSignal("overlay", { open });
    };
    const scheduleCheck = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    const observer = new MutationObserver(scheduleCheck);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-open", "style", "hidden"],
    });
    const unsubscribe = subscribeNativeEvents((event) => {
      if (event.type !== "overlay.close") return;
      // The app no longer counts an overlay (use-native-app-events.ts closes the top one).
      open = false;
      scheduleCheck();
    });

    return () => {
      observer.disconnect();
      unsubscribe();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
}

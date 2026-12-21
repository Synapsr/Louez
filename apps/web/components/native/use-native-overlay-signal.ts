"use client";

import { useEffect } from "react";

import { sendShellSignal } from "@/lib/native/bridge";

import { hasOpenOverlay } from "./util.native-page";

/**
 * `overlay`: whether a dialog, sheet, drawer, menu or popover is open, read
 * from the Base UI popups in the DOM (they carry `data-open`), so every
 * overlay counts without each one reporting itself. A page the router leaves
 * or brings back is only hidden or shown (an inline `display`), its popups
 * untouched: `style` and `hidden` changes are read again too.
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
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(check);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-open", "style", "hidden"],
    });

    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
}

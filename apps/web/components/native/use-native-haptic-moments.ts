"use client";

import { useEffect } from "react";

import { haptic } from "@/lib/native/capabilities";

import { hapticControlOf, hapticForControl, hapticForToast } from "./util.native-haptics";

/** One tap plays one haptic: a label forwards its click to the field inside it. */
const SAME_TAP_MS = 120;

/**
 * Haptics on the moments that matter only (util.native-haptics.ts): a value
 * or a choice changing, the primary button, a destructive confirmation, and
 * the success, warning or error toast a mutation ends with. Read from the
 * DOM, so no component has to call them (pull-to-refresh is the app's own).
 */
export function useNativeHapticMoments() {
  useEffect(() => {
    let lastTapAt = Number.NEGATIVE_INFINITY;
    const onClick = (event: MouseEvent) => {
      const control = hapticControlOf(event.target instanceof Element ? event.target : null);
      if (!control || event.timeStamp - lastTapAt < SAME_TAP_MS) return;
      const style = hapticForControl(control);
      if (!style) return;
      lastTapAt = event.timeStamp;
      haptic(style);
    };

    const toastObserver = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of Array.from(record.addedNodes)) {
          if (!(node instanceof Element)) continue;
          const toast = node.matches("[data-type]") ? node : node.querySelector("[data-type]");
          if (!toast?.closest('[data-slot="toast-viewport"]')) continue;
          const style = hapticForToast(toast.getAttribute("data-type"));
          if (style) {
            haptic(style);
            return;
          }
        }
      }
    });

    // Capture: read before the control's own handler changes its state.
    document.addEventListener("click", onClick, true);
    toastObserver.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener("click", onClick, true);
      toastObserver.disconnect();
    };
  }, []);
}

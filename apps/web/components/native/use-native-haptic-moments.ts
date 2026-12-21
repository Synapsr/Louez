"use client";

import { useEffect } from "react";

import { haptic } from "@/lib/native/capabilities";

/** A switch or a toggle: the light tick of a selection. */
const SELECTION_CONTROL = '[role="switch"], [data-slot="toggle"], [role="checkbox"]';
/** The red button of a confirmation dialog (a deletion, a cancellation). */
const DESTRUCTIVE_CONFIRM =
  '[role="alertdialog"] [data-variant="destructive"], [role="dialog"] [data-variant="destructive"]';

/**
 * Haptics on the moments that matter only: a success or an error toast, a
 * switch or toggle flipped, a destructive confirmation. Read from the DOM, so
 * no component has to call them (pull-to-refresh is the app's own).
 */
export function useNativeHapticMoments() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const control = target.closest<HTMLElement>(`${DESTRUCTIVE_CONFIRM}, ${SELECTION_CONTROL}`);
      if (!control || control.matches(":disabled, [aria-disabled='true'], [data-disabled]")) return;
      haptic(control.matches(DESTRUCTIVE_CONFIRM) ? "warning" : "selection");
    };

    const toastObserver = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of Array.from(record.addedNodes)) {
          if (!(node instanceof Element)) continue;
          const toast = node.matches("[data-type]") ? node : node.querySelector("[data-type]");
          if (!toast?.closest('[data-slot="toast-viewport"]')) continue;
          const type = toast.getAttribute("data-type");
          if (type === "success" || type === "error") {
            haptic(type);
            return;
          }
        }
      }
    });

    document.addEventListener("click", onClick, true);
    toastObserver.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener("click", onClick, true);
      toastObserver.disconnect();
    };
  }, []);
}

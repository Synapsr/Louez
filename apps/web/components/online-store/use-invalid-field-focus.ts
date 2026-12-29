"use client";

import { useEffect, useRef, useState } from "react";

import type { OnlineStoreSection } from "./online-store.constants";

const INVALID_CONTROL_SELECTOR = '[aria-invalid="true"]';

/**
 * Brings the first invalid control of a panel into view and focuses it, in
 * the order the merchant reads the fields. False while there is none.
 */
export const focusFirstInvalidControl = (root: ParentNode): boolean => {
  const control = root.querySelector<HTMLElement>(INVALID_CONTROL_SELECTOR);
  if (!control) return false;

  control.scrollIntoView({ block: "center" });
  control.focus({ preventScroll: true });

  return true;
};

/**
 * After a refused save, focuses the first invalid field of a section once
 * that section's panel shows it: at once when it is already on screen, or
 * when its route has rendered (fields can mount a moment after the route).
 * Each request focuses once; coming back to the section later leaves the
 * focus alone.
 */
export const useInvalidFieldFocus = (section: OnlineStoreSection) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const [request, setRequest] = useState<{ section: OnlineStoreSection } | null>(null);
  const handledRef = useRef<typeof request>(null);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || !request || request.section !== section || handledRef.current === request) {
      return;
    }

    const focus = () => {
      if (!focusFirstInvalidControl(panel)) return false;
      handledRef.current = request;
      return true;
    };
    if (focus()) return;

    const observer = new MutationObserver(() => {
      if (focus()) observer.disconnect();
    });
    observer.observe(panel, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-invalid"],
    });

    return () => observer.disconnect();
  }, [request, section]);

  return {
    panelRef,
    focusInvalidField: (target: OnlineStoreSection) => setRequest({ section: target }),
  };
};

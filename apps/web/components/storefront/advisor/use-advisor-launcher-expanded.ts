"use client";

import { useEffect, useState } from "react";

const FOLDED_KEY = "louez_advisor_launcher_folded";
/** Scroll distance after which the phone label folds away. */
const FOLD_AFTER_PX = 48;

/**
 * Phones: the launcher shows its label on the first visit, then folds into a
 * bubble as soon as the customer scrolls, and stays folded for the session.
 */
export const useAdvisorLauncherExpanded = (withLabel: boolean): boolean => {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!withLabel || window.scrollY >= FOLD_AFTER_PX) return;
    try {
      if (sessionStorage.getItem(FOLDED_KEY) === "1") return;
    } catch {
      // Storage unavailable: the label just shows again on each page
    }
    setExpanded(true);

    const onScroll = () => {
      if (window.scrollY < FOLD_AFTER_PX) return;
      setExpanded(false);
      try {
        sessionStorage.setItem(FOLDED_KEY, "1");
      } catch {
        // Storage unavailable: the label just shows again on each page
      }
      window.removeEventListener("scroll", onScroll);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [withLabel]);

  return expanded;
};

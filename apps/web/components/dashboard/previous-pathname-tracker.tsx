"use client";

import { useTrackPreviousPathname } from "@/hooks/use-back-to";

/** Lets back buttons return through the history: see `useBackTo`. */
export function PreviousPathnameTracker() {
  useTrackPreviousPathname();
  return null;
}

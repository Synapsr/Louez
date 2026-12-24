"use client";

import { useMemo } from "react";

import { useQueryState } from "nuqs";

import { useStoreTimezone } from "@/contexts/store-context";

import { createCalendarDateParser } from "./calendar-query";

/**
 * Reads and writes the `date` search param shared by both timeline views.
 *
 * `history: "replace"` keeps scrolling through time out of the browser's back
 * stack — one back press should leave the timeline, not rewind it day by day.
 */
export function useTimelineDateParam() {
  const timezone = useStoreTimezone();
  const parser = useMemo(
    () => createCalendarDateParser(timezone).withOptions({ history: "replace" }),
    [timezone],
  );
  return useQueryState("date", parser);
}

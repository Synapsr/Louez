import { toCalendarDay } from "@louez/utils";

import { orpc } from "@/lib/orpc/react";

import {
  chunkRange,
  getChunkIndices,
  initialTimelineWindow,
  TIMELINE_STALE_TIME,
} from "./util.timeline-chunks";

const chunk = (index: number, timezone: string | undefined) => {
  const { start, end } = chunkRange(index, timezone);

  // The session's current store; switching stores reloads the page and its cache.
  return orpc.dashboard.reservations.listCalendarPeriod.queryOptions({
    input: { from: start, to: end },
    select: (page) => page.items,
    staleTime: TIMELINE_STALE_TIME,
  });
};

export const reservationCalendarQueries = {
  initialWindow: initialTimelineWindow,
  /** `windowStart` is a calendar day; the chunks run from midnight to midnight at the store. */
  forWindow: (windowStart: Date, daysCount: number, timezone: string | undefined) =>
    getChunkIndices(windowStart, daysCount).map((index) => chunk(index, timezone)),
  initial: (timezone: string | undefined) => {
    const window = initialTimelineWindow(toCalendarDay(new Date(), timezone));
    return reservationCalendarQueries.forWindow(window.start, window.daysCount, timezone);
  },
  key: () => orpc.dashboard.reservations.listCalendarPeriod.key(),
};

import type { orpcClient } from "@/lib/orpc/client";
import { orpc } from "@/lib/orpc/react";

import {
  TIMELINE_STALE_TIME,
  chunkRange,
  getChunkIndices,
  initialTimelineWindow,
} from "./util.timeline-chunks";

/** One raw (reservation, product) row as the planning timeline procedure returns it. */
export type PlanningTimelineEntry = Awaited<
  ReturnType<typeof orpcClient.dashboard.reservations.getPlanningTimeline>
>["items"][number];

/**
 * One cached query per fixed 28-day chunk. Chunk boundaries only depend on the
 * index and the store's clock, so the same calendar days always serialize to
 * the same query input — and therefore the same cache entry, whichever window is
 * currently on screen.
 */
const chunk = (index: number, timezone: string | undefined) => {
  const { start, end } = chunkRange(index, timezone);

  // The session's current store; switching stores reloads the page and its cache.
  return orpc.dashboard.reservations.getPlanningTimeline.queryOptions({
    input: { from: start, to: end },
    select: (page) => page.items,
    staleTime: TIMELINE_STALE_TIME,
  });
};

export const reservationPlanningQueries = {
  initialWindow: initialTimelineWindow,
  /** `windowStart` is a calendar day; the chunks run from midnight to midnight at the store. */
  forWindow: (windowStart: Date, daysCount: number, timezone: string | undefined) =>
    getChunkIndices(windowStart, daysCount).map((index) => chunk(index, timezone)),
  key: () => orpc.dashboard.reservations.getPlanningTimeline.key(),
};

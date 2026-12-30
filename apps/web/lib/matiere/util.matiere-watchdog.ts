/**
 * How long a sky may hold the page. A frame's time runs from the browser frame the sky drew in to
 * the next one: what the page waited for the sky, its GPU included.
 */
export const MATIERE_FRAME_BUDGET = {
  /** Its setup (context, programs) and its first frame, together. */
  startMs: 250,
  /** A frame is slow past this: under 20 frames a second. */
  slowFrameMs: 50,
  /** Slow frames among the last `recentFrames` that stop the sky. */
  slowFrames: 3,
  recentFrames: 10,
} as const;

/** Judges a sky's frames against its budget: false once the sky should give way to its poster. */
export const createFrameWatchdog = (budget = MATIERE_FRAME_BUDGET) => {
  const recent: boolean[] = [];
  return {
    start: (milliseconds: number) => milliseconds <= budget.startMs,
    frame: (milliseconds: number) => {
      recent.push(milliseconds > budget.slowFrameMs);
      if (recent.length > budget.recentFrames) recent.shift();
      return recent.filter(Boolean).length < budget.slowFrames;
    },
  };
};

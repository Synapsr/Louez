import { z } from "zod";

/** The app icon badge takes no argument: it is always the caller's own. */
export const getAppBadgeInput = z.strictObject({});

/** The signed-in user's pending requests over every store they belong to. */
export const getAppBadgeOutput = z.strictObject({
  pendingReservations: z.number().int().min(0),
});

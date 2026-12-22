import { z } from "zod";

/** The store's calendar feed (ICS): its URL holds a token that opens it without signing in. */

export const icsTokenOutput = z.object({ token: z.string() });

/** All the calendar dialog shows, in one read. */
export const calendarSyncStateOutput = z.object({
  token: z.string(),
  googleConnected: z.boolean(),
});

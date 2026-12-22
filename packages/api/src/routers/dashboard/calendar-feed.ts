import { calendarSyncStateOutput, icsTokenOutput } from "../../contracts/calendar-feed";
import {
  getCalendarSyncState as readCalendarSyncState,
  getIcsToken as readIcsToken,
  regenerateIcsToken as renewIcsToken,
} from "../../services/calendar-feed";
import { sessionStoreProcedure } from "./session-procedures";

/**
 * The store's calendar feed, whose token opens it without signing in. Reading
 * it makes the token the first time, for a member who manages the settings.
 */

const READ = { domain: "integrations", level: "read" } as const;

export const getCalendarSyncState = sessionStoreProcedure("integrations.getCalendarSyncState", READ)
  .output(calendarSyncStateOutput)
  .handler(({ context }) => readCalendarSyncState(context.store, context.actor.role));

export const getIcsToken = sessionStoreProcedure("integrations.getIcsToken", READ)
  .output(icsTokenOutput)
  .handler(({ context }) => readIcsToken(context.store, context.actor.role));

/** The links given out before stop working. */
export const regenerateIcsToken = sessionStoreProcedure("integrations.regenerateIcsToken", {
  domain: "integrations",
  level: "write",
  role: "manage_settings",
})
  .meta({ secretOutput: true })
  .output(icsTokenOutput)
  .handler(({ context }) => renewIcsToken(context.actor.storeId));

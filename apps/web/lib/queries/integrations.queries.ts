import { orpc } from "@/lib/orpc/react";

/** The store's calendar feed. */
export const calendarFeedQueries = {
  /** The feed's token, made the first time it is asked for. */
  icsToken: () => orpc.dashboard.integrations.getIcsToken.queryOptions(),
  /** The same token, and whether Google Calendar is connected. */
  syncState: () => orpc.dashboard.integrations.getCalendarSyncState.queryOptions(),
};

export const integrationsMutations = {
  /** A new feed token: the links given out before stop working. */
  regenerateIcsToken: () => orpc.dashboard.integrations.regenerateIcsToken.mutationOptions(),
  /** Asks the Louez team for an integration it lacks. */
  request: () => orpc.dashboard.integrations.request.mutationOptions(),
};

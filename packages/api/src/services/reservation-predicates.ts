import { eq } from "drizzle-orm";

import { reservations } from "@louez/db";

/**
 * A request waiting on the owner: every pending reservation, as the
 * `?status=pending` list shows them (prod's definition). One whose online
 * payment is underway stays counted: the list holds it too. The home, the
 * bell's poll, `get_dashboard_stats` and the MCP pending resource read it.
 */
export const pendingReservationSql = () => eq(reservations.status, "pending");

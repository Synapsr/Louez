import { db, excludeTestReservations, reservations, stores } from "@louez/db";
import { dashboardStats, revenueReport } from "@louez/api/services/analytics";
import { pendingReservationSql } from "@louez/api/services/store-metrics";
import { toStoreDate } from "@louez/utils";
import { and, eq } from "drizzle-orm";
import type { McpServer } from "@modelcontextprotocol/server";

import type { McpRequestContext } from "../auth/context";
import { hasPermission } from "../auth/context";
import { formatCurrency } from "../utils/formatting";

/** What the store's figures need: its time zone and its currency. */
export async function analyticsStore(storeId: string) {
  const store = await db.query.stores.findFirst({
    where: eq(stores.id, storeId),
    columns: { id: true, settings: true },
  });
  return store ?? { id: storeId, settings: null };
}

/**
 * The payments a revenue figure left out because they are in another currency
 * than the store's, as one line, or nothing when there are none.
 */
export function otherCurrenciesLine(
  others: readonly { currency: string; amount: string; paymentCount: number }[],
  over: string,
): string {
  if (others.length === 0) return "";
  const amounts = others.map(
    (other) => `${other.amount} ${other.currency} (${other.paymentCount} payments)`,
  );
  return `  Left out of the revenue, received ${over} in other currencies: ${amounts.join(", ")}\n`;
}

export function registerDashboardResources(server: McpServer, ctx: McpRequestContext) {
  server.registerResource(
    "dashboard-summary",
    "louez://dashboard/summary",
    {
      description:
        "Business summary: the last 30 days of revenue and reservations, and the reservations by status",
      mimeType: "text/plain",
    },
    async () => {
      if (!hasPermission(ctx, "analytics", "read")) {
        return {
          contents: [
            {
              uri: "louez://dashboard/summary",
              text: "Permission denied: requires analytics:read",
            },
          ],
        };
      }
      const now = new Date();

      // The last 30 days, as the dashboard's sales page counts them, and the
      // reservations as the home counts them (get_dashboard_stats).
      const store = await analyticsStore(ctx.storeId);
      const [report, stats] = await Promise.all([
        revenueReport(store, { period: "30d" }, now),
        dashboardStats(store, now),
      ]);

      const text =
        `Business Summary — ${ctx.storeName}\n\n` +
        `Last 30 days (from ${report.window.start.toISOString()}, ${report.window.timezone}, up to now):\n` +
        `  Revenue (rental payments received): ${report.revenue} ${report.currency}\n` +
        otherCurrenciesLine(report.otherCurrencies, "over these 30 days") +
        `  Reservations starting: ${report.reservations}\n\n` +
        `Current reservations:\n` +
        `  Pending (waiting for the store's answer): ${stats.reservations.pending}\n` +
        `  Confirmed: ${stats.reservations.confirmed}\n` +
        `  Ongoing: ${stats.reservations.ongoing}\n` +
        `  Completed: ${stats.reservations.completed}\n` +
        `  Overdue from previous days: ${stats.reservations.overdue.departures} pickups, ${stats.reservations.overdue.returns} returns`;

      return { contents: [{ uri: "louez://dashboard/summary", text }] };
    },
  );

  server.registerResource(
    "pending-reservations",
    "louez://dashboard/reservations/pending",
    { description: "Reservations pending action (to confirm or reject)", mimeType: "text/plain" },
    async () => {
      if (!hasPermission(ctx, "reservations", "read")) {
        return {
          contents: [
            {
              uri: "louez://dashboard/reservations/pending",
              text: "Permission denied: requires reservations:read",
            },
          ],
        };
      }
      const rows = await db.query.reservations.findMany({
        where: and(
          eq(reservations.storeId, ctx.storeId),
          // Every pending request, as the home and the list count them.
          pendingReservationSql(),
          // An agent never sees a test reservation.
          excludeTestReservations(),
        ),
        with: { customer: { columns: { firstName: true, lastName: true, email: true } } },
        orderBy: [reservations.createdAt],
        limit: 50,
      });

      if (rows.length === 0) {
        return {
          contents: [
            { uri: "louez://dashboard/reservations/pending", text: "No pending reservations." },
          ],
        };
      }

      const lines = rows.map(
        (r) =>
          `#${r.number} — ${r.customer?.firstName} ${r.customer?.lastName} (${r.customer?.email})\n` +
          `  ${toStoreDate(r.startDate, ctx.timezone)} → ${toStoreDate(r.endDate, ctx.timezone)} — ${formatCurrency(r.totalAmount)}`,
      );

      return {
        contents: [
          {
            uri: "louez://dashboard/reservations/pending",
            text: `Pending reservations (${rows.length}):\n\n${lines.join("\n\n")}`,
          },
        ],
      };
    },
  );
}

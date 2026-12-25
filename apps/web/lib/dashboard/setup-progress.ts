import { and, count, eq, sql } from "drizzle-orm";

import {
  customers,
  db,
  excludeTestCustomers,
  excludeTestReservations,
  products,
  reservations,
} from "@louez/db";

/**
 * Whether the setup list shows the "activate online payments" step: hidden for
 * stores that chose request mode, or that nothing serves where they are; otherwise
 * tracks whether something charges (it can be left pending during onboarding —
 * payment mode silently degrades to request mode until it's done).
 */
export type OnlinePaymentsStep = "hidden" | "todo" | "done";

/**
 * The counts the setup list needs, and nothing more: it runs on every page.
 * Test reservations and test customers never count (prod read the launch
 * milestones, which leave them out): a trial booking must not tick a step.
 */
export interface SetupProgressCounts {
  activeProductCount: number;
  customerCount: number;
  totalReservations: number;
  completedReservations: number;
}

/** The reservations the setup list counts: the store's, test ones left out. */
export const setupReservationsWhere = (storeId: string) =>
  and(eq(reservations.storeId, storeId), excludeTestReservations());

/** The customers the setup list counts: the store's, test ones left out. */
export const setupCustomersWhere = (storeId: string) =>
  and(eq(customers.storeId, storeId), excludeTestCustomers());

export async function getSetupProgressCounts(storeId: string): Promise<SetupProgressCounts> {
  const [productRows, customerRows, reservationRows] = await Promise.all([
    db
      .select({ active: count() })
      .from(products)
      .where(and(eq(products.storeId, storeId), eq(products.status, "active"))),
    db.select({ total: count() }).from(customers).where(setupCustomersWhere(storeId)),
    db
      .select({
        total: count(),
        completed: sql<number>`SUM(CASE WHEN ${reservations.status} = 'completed' THEN 1 ELSE 0 END)`,
      })
      .from(reservations)
      .where(setupReservationsWhere(storeId)),
  ]);

  return {
    activeProductCount: productRows[0]?.active ?? 0,
    customerCount: customerRows[0]?.total ?? 0,
    totalReservations: reservationRows[0]?.total ?? 0,
    completedReservations: Number(reservationRows[0]?.completed) || 0,
  };
}

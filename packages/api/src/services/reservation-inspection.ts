import { db, inspections, products, reservationItems, type ReservationStatus } from "@louez/db";
import {
  RECORDED_INSPECTION_STATUSES,
  type InspectionType,
  type StoreSettings,
} from "@louez/types";
import { and, eq, inArray } from "drizzle-orm";

type Executor = Pick<typeof db, "select">;

/**
 * The inspection the store requires before a change to `to` (Settings >
 * Inventory inspection, mode `required`): a departure one before pickup, a
 * return one before the return. `optional` and `recommended` require none.
 */
function requiredInspectionOf(
  settings: StoreSettings | null,
  to: ReservationStatus,
): InspectionType | null {
  const inspection = settings?.inspection;
  if (!inspection?.enabled || inspection.mode !== "required") return null;
  if (to === "ongoing") return "departure";
  if (to === "completed") return "return";
  return null;
}

/**
 * Whether the reservation has a line an inspection covers: one of a product
 * of the catalog, as the inspection's page lists them. A reservation of
 * typed-in lines only has nothing to inspect, and requires no inspection.
 */
async function hasInspectableLines(executor: Executor, reservationId: string): Promise<boolean> {
  const [line] = await executor
    .select({ id: reservationItems.id })
    .from(reservationItems)
    .innerJoin(products, eq(products.id, reservationItems.productId))
    .where(eq(reservationItems.reservationId, reservationId))
    .limit(1);
  return line !== undefined;
}

/** Whether the reservation has an inspection of this type finished: a draft does not count. */
async function hasInspection(
  executor: Executor,
  reservationId: string,
  storeId: string,
  type: InspectionType,
): Promise<boolean> {
  const [row] = await executor
    .select({ id: inspections.id })
    .from(inspections)
    .where(
      and(
        eq(inspections.reservationId, reservationId),
        eq(inspections.storeId, storeId),
        eq(inspections.type, type),
        inArray(inspections.status, [...RECORDED_INSPECTION_STATUSES]),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * The inspection the store requires before this change and that was not
 * finished yet; null when nothing is missing. The status change refuses on
 * it, and the reservation's read announces it, by this one rule.
 */
export async function readMissingInspection(
  executor: Executor,
  reservation: { id: string; storeId: string; settings: StoreSettings | null },
  to: ReservationStatus,
): Promise<InspectionType | null> {
  const type = requiredInspectionOf(reservation.settings, to);
  if (!type) return null;
  if (!(await hasInspectableLines(executor, reservation.id))) return null;
  return (await hasInspection(executor, reservation.id, reservation.storeId, type)) ? null : type;
}

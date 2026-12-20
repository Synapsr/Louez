import type { ProductInventoryUnit } from "../queries";

type StockUnit = Pick<ProductInventoryUnit, "lifecycleStatus" | "currentDowntime">;

/**
 * The tracked stock as the Stock tile shows it: units in the fleet, and those
 * of them not held by a downtime under way. A downtime that starts later
 * leaves its unit in service today.
 */
export const getTrackedStock = (units: StockUnit[], now: Date) => {
  const activeUnits = units.filter((unit) => unit.lifecycleStatus === "active");
  const inService = activeUnits.filter(
    (unit) => !unit.currentDowntime || unit.currentDowntime.startsAt > now,
  ).length;
  return { inService, total: activeUnits.length };
};

import { asc, isNull } from "drizzle-orm";

import { reservationItemReturns } from "@louez/db";

/**
 * What a line's partial returns gave back (docs/domain/reservation-invariants.md,
 * S7): every reader of a reservation's stock reads its lines' active returns
 * with `with: { returns: ACTIVE_RETURNS }`, and counts them here, so a return
 * frees the same stock for the storefront, the writers, the calendars and the
 * agents.
 */

/** A line's active (not cancelled) partial returns, for a relational read of its items. */
export const ACTIVE_RETURNS = {
  where: isNull(reservationItemReturns.cancelledAt),
  columns: { quantity: true, returnedAt: true },
  with: { units: { columns: { productUnitId: true } } },
} as const;

/** One active partial return of a line: how many it gave back, when, and which tracked units. */
export interface ActiveReturn {
  quantity: number;
  returnedAt: Date;
  units: ReadonlyArray<{ productUnitId: string | null }>;
}

/**
 * What a line still has out: its quantity less what its active returns gave
 * back, and the units it holds less the ones they gave back. What a stock
 * check asks of an ongoing reservation's own lines (an extension, new dates).
 */
export function outstandingOf<Unit extends { productUnitId: string | null }>(item: {
  quantity: number;
  assignedUnits: readonly Unit[];
  returns: readonly ActiveReturn[];
}): { quantity: number; assignedUnits: Unit[] } {
  const returnedUnitIds = new Set(
    item.returns.flatMap((entry) =>
      entry.units.flatMap((unit) => (unit.productUnitId ? [unit.productUnitId] : [])),
    ),
  );
  const returned = item.returns.reduce((sum, entry) => sum + entry.quantity, 0);
  return {
    quantity: Math.max(0, item.quantity - returned),
    assignedUnits: item.assignedUnits.filter(
      (unit) => !unit.productUnitId || !returnedUnitIds.has(unit.productUnitId),
    ),
  };
}

/** Every partial return of a line, as answers show them: `with: { returns: RETURNS_READ }`. */
export const RETURNS_READ = {
  columns: {
    id: true,
    reservationItemId: true,
    actionKey: true,
    quantity: true,
    returnedAt: true,
    returnedByUserId: true,
    cancelledAt: true,
    cancelledByUserId: true,
  } as const,
  with: {
    units: { columns: { productUnitId: true, identifierSnapshot: true, downtimeId: true } },
  } as const,
  orderBy: [asc(reservationItemReturns.returnedAt), asc(reservationItemReturns.id)],
};

/** A return read with `RETURNS_READ`, as `reservationReturnSchema` states it. */
export function toReservationReturn(row: {
  id: string;
  reservationItemId: string;
  actionKey: string;
  quantity: number;
  returnedAt: Date;
  returnedByUserId: string | null;
  cancelledAt: Date | null;
  cancelledByUserId: string | null;
  units: ReadonlyArray<{
    productUnitId: string | null;
    identifierSnapshot: string;
    downtimeId: string | null;
  }>;
}) {
  return {
    id: row.id,
    reservationItemId: row.reservationItemId,
    actionKey: row.actionKey,
    quantity: row.quantity,
    units: row.units
      .map((unit) => ({
        productUnitId: unit.productUnitId,
        identifier: unit.identifierSnapshot,
        downtimeId: unit.downtimeId,
      }))
      .sort((a, b) => a.identifier.localeCompare(b.identifier, "en")),
    returnedAt: row.returnedAt,
    returnedByUserId: row.returnedByUserId,
    cancelledAt: row.cancelledAt,
    cancelledByUserId: row.cancelledByUserId,
  };
}

/**
 * A reservation as the stock sees it once part of it came back, for a reader
 * that counts quantities over time (`calculatePeakReservedQuantities`, the
 * dashboard's availability warnings): what is still out, to its end, then
 * what each return gave back, to that return (never past the end), each a
 * reservation of its own, so the turnover buffer counts from the return.
 */
export function splitByReturns<
  Item extends { quantity: number; returns: readonly ActiveReturn[] },
  Rest extends { endDate: Date },
>(
  reservation: Rest & { items: readonly Item[] },
): Array<Rest & { items: Omit<Item, "returns">[] }> {
  const returnedByEnd = new Map<number, Omit<Item, "returns">[]>();
  const outstanding = reservation.items.map(({ returns, ...item }) => {
    for (const entry of returns) {
      const at = Math.min(entry.returnedAt.getTime(), reservation.endDate.getTime());
      returnedByEnd.set(at, [
        ...(returnedByEnd.get(at) ?? []),
        { ...item, quantity: entry.quantity },
      ]);
    }
    const returned = returns.reduce((sum, entry) => sum + entry.quantity, 0);
    return { ...item, quantity: Math.max(0, item.quantity - returned) };
  });
  return [
    { ...reservation, items: outstanding },
    ...[...returnedByEnd].map(([at, items]) => ({ ...reservation, endDate: new Date(at), items })),
  ];
}

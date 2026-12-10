import {
  sql,
  and,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  not,
  notExists,
  or,
} from "drizzle-orm";

import type { Database } from "./index";
import type { SQL } from "drizzle-orm";
import {
  marketplaceBookingAttempts,
  productUnitDowntimes,
  productUnits,
  reservationItemReturnUnits,
  reservationItemReturns,
  reservationItemUnits,
  reservationItems,
  reservations,
} from "./schema";
import { excludeTestReservations } from "./test-reservations";

export const BLOCKING_RESERVATION_STATUSES = ["pending", "confirmed", "ongoing"] as const;

export type BlockingReservationStatus = (typeof BLOCKING_RESERVATION_STATUSES)[number];

export type BusyUnitReason = "overlap" | "buffer";

function applyTurnoverBuffer(date: Date, minutes: number, direction: -1 | 1) {
  return new Date(date.getTime() + direction * Math.max(0, minutes) * 60_000);
}

export function getBlockingReservationStatuses(
  pendingBlocksAvailability: boolean,
): BlockingReservationStatus[] {
  return pendingBlocksAvailability ? [...BLOCKING_RESERVATION_STATUSES] : ["confirmed", "ongoing"];
}

/** Effective stock end includes a live customer extension checkout. */
export function reservationAvailabilityEndSql() {
  return sql<Date>`GREATEST(${reservations.endDate}, COALESCE((
    SELECT FROM_UNIXTIME(MAX(CAST(JSON_UNQUOTE(JSON_EXTRACT(extension_hold.metadata, '$.requestedEndMs')) AS UNSIGNED)) / 1000)
    FROM reservation_activity extension_hold
    WHERE extension_hold.reservation_id = ${reservations.id}
      AND JSON_UNQUOTE(JSON_EXTRACT(extension_hold.metadata, '$.kind')) = 'rental_extension'
      AND JSON_UNQUOTE(JSON_EXTRACT(extension_hold.metadata, '$.status')) = 'checkout'
      AND CAST(JSON_UNQUOTE(JSON_EXTRACT(extension_hold.metadata, '$.expiresMs')) AS UNSIGNED) > UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000
  ), ${reservations.endDate}))`.mapWith(reservations.endDate);
}

/**
 * An assigned unit still belongs to its reservation while the rental has not
 * ended, or while it is `ongoing` (an overdue return is still out), unless a
 * partial return gave it back. A pending or confirmed reservation whose end has
 * passed was simply never closed; it must not lock the unit in the catalogue
 * forever. For a query over `reservation_item_units` joined to its reservation.
 */
export function reservationStillHoldsUnitsSql(now: Date = new Date()): SQL | undefined {
  return and(
    or(eq(reservations.status, "ongoing"), gte(reservationAvailabilityEndSql(), now)),
    not(assignedUnitReturnedSql()),
  );
}

/**
 * When an active partial return gave an assigned unit back, or null while the
 * unit is still out: for a query over `reservation_item_units`.
 */
function assignedUnitReturnedAtSql() {
  return sql`(
    SELECT MIN(${reservationItemReturns.returnedAt})
    FROM ${reservationItemReturnUnits}
    INNER JOIN ${reservationItemReturns}
      ON ${reservationItemReturns.id} = ${reservationItemReturnUnits.returnId}
    WHERE ${reservationItemReturns.reservationItemId} = ${reservationItemUnits.reservationItemId}
      AND ${reservationItemReturnUnits.productUnitId} = ${reservationItemUnits.productUnitId}
      AND ${reservationItemReturns.cancelledAt} IS NULL
  )`;
}

/**
 * Until when an assignment holds its unit: the instant an active partial
 * return gave the unit back, a late return included (the unit was out until
 * then), or else the reservation's availability end
 * (`reservationAvailabilityEndSql`). For a query over `reservation_item_units`
 * joined to its reservation.
 */
export function assignmentHoldEndSql() {
  return sql<Date>`COALESCE(${assignedUnitReturnedAtSql()}, ${reservationAvailabilityEndSql()})`.mapWith(
    reservations.endDate,
  );
}

/** Whether an active partial return gave an assigned unit back (`reservation_item_units`). */
export function assignedUnitReturnedSql() {
  return sql`${assignedUnitReturnedAtSql()} IS NOT NULL`;
}

/**
 * An assignment whose hold overlaps a window widened by the turnover buffer,
 * with strict bounds (ADR 0006): `buildReservationOverlapPredicate` with the
 * assignment's own end (`assignmentHoldEndSql`).
 */
export function buildAssignmentOverlapPredicate(params: {
  start: Date;
  end: Date;
  turnoverBufferMinutes: number;
}) {
  const bufferedStart = applyTurnoverBuffer(params.start, params.turnoverBufferMinutes, -1);
  const bufferedEnd = applyTurnoverBuffer(params.end, params.turnoverBufferMinutes, 1);
  const predicate = and(
    lt(reservations.startDate, bufferedEnd),
    gt(assignmentHoldEndSql(), bufferedStart),
  );
  if (!predicate) {
    throw new Error("Failed to build assignment overlap predicate");
  }
  return predicate;
}

export function getReservationAvailabilityEnd(
  reservation: {
    endDate: Date;
    activity?: Array<{ metadata: unknown }>;
  },
  now = Date.now(),
): Date {
  let end = reservation.endDate.getTime();
  for (const row of reservation.activity ?? []) {
    const value = row.metadata;
    if (!value || typeof value !== "object") continue;
    if (!("kind" in value) || value.kind !== "rental_extension") continue;
    if (!("status" in value) || value.status !== "checkout") continue;
    if (!("expiresMs" in value) || typeof value.expiresMs !== "number" || value.expiresMs <= now)
      continue;
    if (
      "requestedEndMs" in value &&
      typeof value.requestedEndMs === "number" &&
      Number.isFinite(value.requestedEndMs)
    ) {
      end = Math.max(end, value.requestedEndMs);
    }
  }
  return new Date(end);
}

/**
 * A reservation whose stock a window may meet, widened by the turnover buffer
 * (ADR 0006): one that starts before the window ends and is held after it
 * starts, to its availability end or to a partial return made after it (a
 * late return held what it gave back until then). A reader of its lines
 * counts what each still asks (`netOfExcludedUnits`).
 */
export function buildReservationOverlapPredicate(params: {
  start: Date;
  end: Date;
  turnoverBufferMinutes: number;
}) {
  const bufferedStart = applyTurnoverBuffer(params.start, params.turnoverBufferMinutes, -1);
  const bufferedEnd = applyTurnoverBuffer(params.end, params.turnoverBufferMinutes, 1);

  const predicate = and(
    lt(reservations.startDate, bufferedEnd),
    or(
      gt(reservationAvailabilityEndSql(), bufferedStart),
      // Named by hand, as `reservationAvailabilityEndSql` does: a relational
      // query renders every column of its where on its own table's alias.
      sql`EXISTS (SELECT 1 FROM reservation_item_returns late_return
        WHERE late_return.reservation_id = ${reservations.id}
          AND late_return.cancelled_at IS NULL
          AND late_return.returned_at > ${bufferedStart})`,
    ),
  );

  if (!predicate) {
    throw new Error("Failed to build reservation overlap predicate");
  }

  return predicate;
}

export function buildReservationAvailabilityPredicate(
  database: Pick<Database, "select">,
  now: Date = new Date(),
) {
  const marketplaceHold = or(
    isNull(reservations.source),
    ne(reservations.source, "marketplace"),
    not(eq(reservations.status, "pending")),
    exists(
      database
        .select({ id: marketplaceBookingAttempts.id })
        .from(marketplaceBookingAttempts)
        .where(
          and(
            eq(marketplaceBookingAttempts.reservationId, reservations.id),
            or(
              eq(marketplaceBookingAttempts.status, "confirmed"),
              and(
                inArray(marketplaceBookingAttempts.status, [
                  "creating_hold",
                  "holding",
                  "checkout_pending",
                ]),
                gt(marketplaceBookingAttempts.expiresAt, now),
              ),
            ),
          ),
        ),
    ),
  );
  // A test reservation never holds stock (test-reservations.ts).
  const predicate = and(excludeTestReservations(), marketplaceHold);
  if (!predicate) {
    throw new Error("Failed to build reservation availability predicate");
  }
  return predicate;
}

export function buildUnitInDowntimeAtPredicate(now: Date) {
  return and(
    lte(productUnitDowntimes.startsAt, now),
    or(isNull(productUnitDowntimes.endsAt), gt(productUnitDowntimes.endsAt, now)),
  );
}

export function buildUnitRentableDuringPredicate(
  database: Pick<Database, "select">,
  startDate: Date,
  endDate: Date,
) {
  return and(
    eq(productUnits.lifecycleStatus, "active"),
    notExists(
      database
        .select({ id: productUnitDowntimes.id })
        .from(productUnitDowntimes)
        .where(
          and(
            eq(productUnitDowntimes.productUnitId, productUnits.id),
            lt(productUnitDowntimes.startsAt, endDate),
            or(isNull(productUnitDowntimes.endsAt), gt(productUnitDowntimes.endsAt, startDate)),
          ),
        ),
    ),
  );
}

export async function findBusyUnitIds(
  database: Pick<Database, "select">,
  params: {
    unitIds: string[];
    start: Date;
    end: Date;
    blockingStatuses: readonly BlockingReservationStatus[];
    turnoverBufferMinutes: number;
    excludeReservationItemId?: string;
  },
): Promise<Map<string, BusyUnitReason>> {
  if (params.unitIds.length === 0 || params.blockingStatuses.length === 0) {
    return new Map();
  }

  const conditions: SQL<unknown>[] = [
    inArray(reservationItemUnits.productUnitId, params.unitIds),
    inArray(reservations.status, [...params.blockingStatuses]),
    buildReservationAvailabilityPredicate(database),
    // A unit a partial return gave back is held only until then.
    buildAssignmentOverlapPredicate({
      start: params.start,
      end: params.end,
      turnoverBufferMinutes: params.turnoverBufferMinutes,
    }),
  ];

  if (params.excludeReservationItemId) {
    conditions.push(not(eq(reservationItems.id, params.excludeReservationItemId)));
  }

  const assignments = await database
    .select({
      productUnitId: reservationItemUnits.productUnitId,
      reservationStart: reservations.startDate,
      reservationEnd: assignmentHoldEndSql(),
    })
    .from(reservationItemUnits)
    .innerJoin(reservationItems, eq(reservationItemUnits.reservationItemId, reservationItems.id))
    .innerJoin(reservations, eq(reservationItems.reservationId, reservations.id))
    .where(and(...conditions));

  const busyUnitIds = new Map<string, BusyUnitReason>();

  for (const assignment of assignments) {
    if (!assignment.productUnitId) {
      continue;
    }

    const reason =
      assignment.reservationStart < params.end && assignment.reservationEnd > params.start
        ? "overlap"
        : "buffer";

    if (reason === "overlap" || !busyUnitIds.has(assignment.productUnitId)) {
      busyUnitIds.set(assignment.productUnitId, reason);
    }
  }

  return busyUnitIds;
}

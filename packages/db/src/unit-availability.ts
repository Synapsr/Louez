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
  reservationItemUnits,
  reservationItems,
  reservations,
} from "./schema";

export const BLOCKING_RESERVATION_STATUSES = ["pending", "confirmed", "ongoing"] as const;

export type BlockingReservationStatus = (typeof BLOCKING_RESERVATION_STATUSES)[number];

export type BusyUnitReason = "overlap" | "buffer";

/**
 * Stand-in for the end of a reservation that has no return date yet in
 * in-memory JS calculations. SQL queries must use `IS NULL` checks instead of
 * comparing this sentinel against MySQL `TIMESTAMP` columns.
 */
export const OPEN_ENDED_RESERVATION_END = new Date("9999-12-31T23:59:59.000Z");

function applyTurnoverBuffer(date: Date, minutes: number, direction: -1 | 1) {
  return new Date(date.getTime() + direction * Math.max(0, minutes) * 60_000);
}

export function getBlockingReservationStatuses(
  pendingBlocksAvailability: boolean,
): BlockingReservationStatus[] {
  return pendingBlocksAvailability ? [...BLOCKING_RESERVATION_STATUSES] : ["confirmed", "ongoing"];
}

/**
 * Effective stock end includes a live customer extension checkout. Returns `null`
 * for open-ended reservations (`endDate` null); callers must handle `isNull(reservations.endDate)`.
 */
export function reservationAvailabilityEndSql() {
  return sql<Date | null>`GREATEST(${reservations.endDate}, COALESCE((
    SELECT FROM_UNIXTIME(MAX(CAST(JSON_UNQUOTE(JSON_EXTRACT(extension_hold.metadata, '$.requestedEndMs')) AS UNSIGNED)) / 1000)
    FROM reservation_activity extension_hold
    WHERE extension_hold.reservation_id = ${reservations.id}
      AND JSON_UNQUOTE(JSON_EXTRACT(extension_hold.metadata, '$.kind')) = 'rental_extension'
      AND JSON_UNQUOTE(JSON_EXTRACT(extension_hold.metadata, '$.status')) = 'checkout'
      AND CAST(JSON_UNQUOTE(JSON_EXTRACT(extension_hold.metadata, '$.expiresMs')) AS UNSIGNED) > UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000
  ), ${reservations.endDate}))`.mapWith(reservations.endDate);
}

/**
 * Matches reservations whose effective availability end is strictly after `date`,
 * including open-ended reservations (`endDate` is `NULL`).
 */
export function reservationEndsAfterSql(date: Date) {
  const predicate = or(isNull(reservations.endDate), gt(reservationAvailabilityEndSql(), date));
  if (!predicate) {
    throw new Error("Failed to build reservation ends-after predicate");
  }
  return predicate;
}

/**
 * An assigned unit still belongs to its reservation while the rental has not
 * ended, while it is open-ended (`endDate` is `NULL`), or while it is `ongoing`
 * (an overdue return is still out). A pending or confirmed reservation whose end
 * has passed was simply never closed; it must not lock the unit in the catalogue
 * forever.
 */
export function reservationStillHoldsUnitsSql(now: Date = new Date()): SQL | undefined {
  return or(
    eq(reservations.status, "ongoing"),
    isNull(reservations.endDate),
    gte(reservationAvailabilityEndSql(), now),
  );
}

export function getReservationAvailabilityEnd(
  reservation: {
    endDate: Date | null;
    activity?: Array<{ metadata: unknown }>;
  },
  now = Date.now(),
): Date {
  let end = reservation.endDate?.getTime() ?? OPEN_ENDED_RESERVATION_END.getTime();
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

export function buildReservationOverlapPredicate(params: {
  start: Date;
  end: Date | null;
  turnoverBufferMinutes: number;
}) {
  const bufferedStart = applyTurnoverBuffer(params.start, params.turnoverBufferMinutes, -1);
  const endCondition = reservationEndsAfterSql(bufferedStart);

  if (params.end === null) {
    return endCondition;
  }

  const bufferedEnd = applyTurnoverBuffer(params.end, params.turnoverBufferMinutes, 1);

  const predicate = and(lt(reservations.startDate, bufferedEnd), endCondition);

  if (!predicate) {
    throw new Error("Failed to build reservation overlap predicate");
  }

  return predicate;
}

export function buildReservationAvailabilityPredicate(
  database: Pick<Database, "select">,
  now: Date = new Date(),
) {
  const predicate = or(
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
  endDate: Date | null,
) {
  const downtimeConditions: Array<SQL<unknown> | undefined> = [
    eq(productUnitDowntimes.productUnitId, productUnits.id),
    or(isNull(productUnitDowntimes.endsAt), gt(productUnitDowntimes.endsAt, startDate)),
  ];
  if (endDate !== null) {
    downtimeConditions.push(lt(productUnitDowntimes.startsAt, endDate));
  }

  return and(
    eq(productUnits.lifecycleStatus, "active"),
    notExists(
      database
        .select({ id: productUnitDowntimes.id })
        .from(productUnitDowntimes)
        .where(and(...downtimeConditions)),
    ),
  );
}

export async function findBusyUnitIds(
  database: Pick<Database, "select">,
  params: {
    unitIds: string[];
    start: Date;
    end: Date | null;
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
    buildReservationOverlapPredicate({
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
      reservationEnd: reservationAvailabilityEndSql(),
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

    const overlapsStart = params.end === null || assignment.reservationStart < params.end;
    const overlapsEnd =
      assignment.reservationEnd === null || assignment.reservationEnd > params.start;
    const reason = overlapsStart && overlapsEnd ? "overlap" : "buffer";

    if (reason === "overlap" || !busyUnitIds.has(assignment.productUnitId)) {
      busyUnitIds.set(assignment.productUnitId, reason);
    }
  }

  return busyUnitIds;
}

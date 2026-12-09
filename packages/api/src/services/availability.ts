import { getReservationAvailabilityEnd } from "@louez/db";
import { and, eq, inArray } from "drizzle-orm";

import {
  buildReservationOverlapPredicate,
  buildReservationAvailabilityPredicate,
  buildUnitRentableDuringPredicate,
  db,
  type Database,
  getBlockingReservationStatuses,
  loadConsumableReservedQuantities,
  productUnitDowntimes,
  productUnits,
  productAccessories,
  products,
  reservations,
  stores,
} from "@louez/db";
import type {
  AvailabilityResponse,
  BookingAttributeAxis,
  BusinessHours,
  CombinationAvailability,
  ProductAvailability,
  StockKind,
  StoreSettings,
  UnitAttributes,
} from "@louez/types";
import {
  DEFAULT_COMBINATION_KEY,
  calculatePeakReservedQuantities,
  canonicalizeAttributes,
  divideStockQuantityLimit,
  getAvailableStockQuantity,
  getDeterministicCombinationSortValue,
  getProductCombinationAvailabilityKey,
  normalizeDaySchedule,
} from "@louez/utils";

import { ApiServiceError } from "./errors";
import { ACTIVE_RETURNS, outstandingOf, type ActiveReturn } from "./returned-stock";

type ReservationWithAssignedUnits = {
  activity?: Array<{ metadata: unknown }>;
  status: string;
  startDate: Date;
  endDate: Date;
  items: Array<{
    productId: string | null;
    combinationKey?: string | null;
    selectedAttributes?: UnitAttributes | null;
    quantity: number;
    assignedUnits: Array<{ productUnitId: string | null }>;
    /** Its active partial returns (`ACTIVE_RETURNS`): what they gave back is free from their time. */
    returns: readonly ActiveReturn[];
  }>;
};

type ReservedLine = Omit<ReservationWithAssignedUnits["items"][number], "returns">;

/** What a booked line still asks of the stock, one entry per unit it holds and one for the rest. */
export type NetReservedItem = {
  productId: string | null;
  /** The combination of the unit held, or the one the line chose for the units it has yet to get. */
  combinationKey?: string | null;
  /** What the line chose, for the units it has yet to get. */
  selectedAttributes?: UnitAttributes | null;
  /** A unit the line holds: it counts on that unit's combination and no other. */
  heldUnit: boolean;
  quantity: number;
  stockKind: StockKind;
  consumedQuantity: number;
};

export type NetReservation = { startDate: Date; endDate: Date; items: NetReservedItem[] };

export type ExcludedUnitInfo = {
  lifecycleStatus: "active" | "retired";
  downtimes: Array<{ startsAt: Date; endsAt: Date | null }>;
};

function downtimeOverlaps(
  downtime: { startsAt: Date; endsAt: Date | null },
  startDate: Date,
  endDate: Date,
) {
  return downtime.startsAt < endDate && (!downtime.endsAt || downtime.endsAt > startDate);
}

function excludedUnitAbsorbsReservation(params: {
  reservation: Pick<ReservationWithAssignedUnits, "status" | "startDate" | "endDate">;
  unitInfo: ExcludedUnitInfo | undefined;
}) {
  if (params.reservation.status === "ongoing") {
    return true;
  }

  if (!params.unitInfo || params.unitInfo.lifecycleStatus !== "active") {
    return false;
  }

  return !params.unitInfo.downtimes.some((downtime) =>
    downtimeOverlaps(downtime, params.reservation.startDate, params.reservation.endDate),
  );
}

export async function loadExcludedUnitInfo(
  database: Pick<Database, "select">,
  excludedProductUnitIds: ReadonlySet<string>,
): Promise<Map<string, ExcludedUnitInfo>> {
  if (excludedProductUnitIds.size === 0) {
    return new Map();
  }

  const unitIds = [...excludedProductUnitIds];
  const unitRows = await database
    .select({
      id: productUnits.id,
      lifecycleStatus: productUnits.lifecycleStatus,
    })
    .from(productUnits)
    .where(inArray(productUnits.id, unitIds));
  const downtimeRows = await database
    .select({
      productUnitId: productUnitDowntimes.productUnitId,
      startsAt: productUnitDowntimes.startsAt,
      endsAt: productUnitDowntimes.endsAt,
    })
    .from(productUnitDowntimes)
    .where(inArray(productUnitDowntimes.productUnitId, unitIds));
  const infoByUnitId = new Map<string, ExcludedUnitInfo>();

  for (const unit of unitRows) {
    infoByUnitId.set(unit.id, {
      lifecycleStatus: unit.lifecycleStatus,
      downtimes: [],
    });
  }

  for (const downtime of downtimeRows) {
    const unitInfo = infoByUnitId.get(downtime.productUnitId);
    if (!unitInfo) {
      continue;
    }

    unitInfo.downtimes.push({
      startsAt: downtime.startsAt,
      endsAt: downtime.endsAt,
    });
  }

  return infoByUnitId;
}

type NetOfExcludedUnitsParams = {
  reservations: ReservationWithAssignedUnits[];
  excludedProductUnitIds: ReadonlySet<string>;
  excludedUnitInfo: ReadonlyMap<string, ExcludedUnitInfo>;
  consumableProductIds?: ReadonlySet<string>;
  /**
   * Combination of each rentable unit. An assigned unit is charged to its own
   * combination rather than to the line's: a line booked without a choice
   * that holds the only M unit must make M unavailable, not float.
   */
  combinationKeyByUnitId?: ReadonlyMap<string, string | null>;
};

/**
 * What each reservation asks of the stock, to its availability end: a unit
 * that is out of the stock over the window and absorbs its reservation takes
 * that much off the line, and each rentable unit a line holds counts on its
 * own combination. What a partial return gave back is asked only until its
 * return (never past the availability end), as a reservation of its own: the
 * turnover buffer then counts from the return.
 */
export function netOfExcludedUnits(params: NetOfExcludedUnitsParams): NetReservation[] {
  return params.reservations.flatMap((reservation) => {
    const endDate = getReservationAvailabilityEnd(reservation);
    const outstanding: ReservedLine[] = [];
    const returnedByEnd = new Map<number, ReservedLine[]>();
    for (const { returns, ...item } of reservation.items) {
      const { quantity, assignedUnits } = outstandingOf({ ...item, returns });
      outstanding.push({ ...item, quantity, assignedUnits });
      for (const entry of returns) {
        const at = Math.min(entry.returnedAt.getTime(), endDate.getTime());
        returnedByEnd.set(at, [
          ...(returnedByEnd.get(at) ?? []),
          { ...item, quantity: entry.quantity, assignedUnits: [...entry.units] },
        ]);
      }
    }
    const segments = [
      { endDate, lines: outstanding },
      ...[...returnedByEnd].map(([at, lines]) => ({ endDate: new Date(at), lines })),
    ];
    return segments.map((segment) => {
      const held = { ...reservation, endDate: segment.endDate };
      return {
        startDate: reservation.startDate,
        endDate: segment.endDate,
        items: segment.lines.flatMap((line) => netLine(params, held, line)),
      };
    });
  });
}

/** What one part of a booked line asks of the stock over its reservation's span. */
function netLine(
  params: NetOfExcludedUnitsParams,
  reservation: Pick<ReservationWithAssignedUnits, "status" | "startDate" | "endDate">,
  item: ReservedLine,
): NetReservedItem[] {
  const stockKind: StockKind =
    item.productId && params.consumableProductIds?.has(item.productId)
      ? "consumable"
      : "returnable";
  const assignedCombinationKeys: Array<string | null> = [];
  let excludedAssignedUnitCount = 0;

  for (const unit of item.assignedUnits) {
    if (!unit.productUnitId) continue;
    if (
      params.excludedProductUnitIds.has(unit.productUnitId) &&
      excludedUnitAbsorbsReservation({
        reservation,
        unitInfo: params.excludedUnitInfo.get(unit.productUnitId),
      })
    ) {
      excludedAssignedUnitCount += 1;
      continue;
    }
    if (params.combinationKeyByUnitId?.has(unit.productUnitId)) {
      const unitKey =
        params.combinationKeyByUnitId.get(unit.productUnitId) || DEFAULT_COMBINATION_KEY;
      const exactKey =
        item.combinationKey && item.combinationKey !== DEFAULT_COMBINATION_KEY
          ? item.combinationKey
          : null;
      // An exact booking still owes its combination even when its unit
      // was relabelled since; only a line without one follows the unit.
      assignedCombinationKeys.push(exactKey && exactKey !== unitKey ? exactKey : unitKey);
    }
  }

  const quantity = Math.max(0, item.quantity - Math.min(item.quantity, excludedAssignedUnitCount));
  const assigned = assignedCombinationKeys.slice(0, quantity);
  const unassignedQuantity = quantity - assigned.length;

  return [
    ...assigned.map((combinationKey) => ({
      productId: item.productId,
      combinationKey,
      heldUnit: true,
      quantity: 1,
      stockKind,
      consumedQuantity: 0,
    })),
    ...(unassignedQuantity > 0
      ? [
          {
            productId: item.productId,
            combinationKey: item.combinationKey,
            selectedAttributes: item.selectedAttributes,
            heldUnit: false,
            quantity: unassignedQuantity,
            stockKind,
            consumedQuantity: 0,
          },
        ]
      : []),
  ];
}

export function computeReservedNetOfExcludedUnits(
  params: NetOfExcludedUnitsParams & {
    startDate: Date;
    endDate: Date;
    turnoverBufferMinutes: number;
  },
): {
  reservedByProduct: Map<string, number>;
  reservedByProductCombination: Map<string, number>;
} {
  return calculatePeakReservedQuantities({
    reservations: netOfExcludedUnits(params),
    startDate: params.startDate,
    endDate: params.endDate,
    turnoverBufferMinutes: params.turnoverBufferMinutes,
  });
}

const WEEKDAY_INDEX: Record<string, 0 | 1 | 2 | 3 | 4 | 5 | 6> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function normalizeTimezone(timezone: unknown): string | undefined {
  if (typeof timezone !== "string") {
    return undefined;
  }

  const normalizedTimezone = timezone.trim();
  if (!normalizedTimezone) {
    return undefined;
  }

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: normalizedTimezone }).format(new Date());
    return normalizedTimezone;
  } catch {
    return undefined;
  }
}

function getMinStartDateTime(advanceNoticeMinutes: number = 0): Date {
  return new Date(Date.now() + advanceNoticeMinutes * 60 * 1000);
}

function getDateKeyInTimezone(date: Date, timezone?: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getWeekdayAndTimeInTimezone(
  date: Date,
  timezone?: string,
): { weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6; time: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const weekdayLabel = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";

  return {
    weekday: WEEKDAY_INDEX[weekdayLabel] ?? 0,
    time: `${hour}:${minute}`,
  };
}

function getClosureReason(
  date: Date,
  businessHours: BusinessHours,
  timezone?: string,
): "closure_period" | null {
  if (!businessHours.closurePeriods?.length) {
    return null;
  }

  const dayKey = getDateKeyInTimezone(date, timezone);
  const { time } = getWeekdayAndTimeInTimezone(date, timezone);

  for (const period of businessHours.closurePeriods) {
    if (!period.startDate || !period.endDate) {
      continue;
    }

    if (dayKey >= period.startDate && dayKey <= period.endDate) {
      if (period.startTime && period.endTime) {
        if (time >= period.startTime && time <= period.endTime) {
          return "closure_period";
        }

        continue;
      }

      return "closure_period";
    }
  }

  return null;
}

function validateDateTimeInBusinessHours(
  date: Date,
  businessHours: BusinessHours | undefined,
  timezone?: string,
): {
  valid: boolean;
  reason?: "closure_period" | "day_closed" | "outside_hours";
} {
  if (!businessHours?.enabled) {
    return { valid: true };
  }

  const closureReason = getClosureReason(date, businessHours, timezone);
  if (closureReason) {
    return { valid: false, reason: closureReason };
  }

  const { weekday, time } = getWeekdayAndTimeInTimezone(date, timezone);
  const schedule = normalizeDaySchedule(
    businessHours.schedule[weekday] as unknown as Record<string, unknown>,
  );

  if (!schedule.isOpen) {
    return { valid: false, reason: "day_closed" };
  }

  const inRange = schedule.ranges.some((r) => time >= r.openTime && time <= r.closeTime);

  if (!inRange) {
    return { valid: false, reason: "outside_hours" };
  }

  return { valid: true };
}

function validateRentalPeriod(
  startDate: Date,
  endDate: Date,
  businessHours: BusinessHours | undefined,
  timezone?: string,
) {
  if (!businessHours?.enabled) {
    return { valid: true, errors: [] as string[] };
  }

  const errors: string[] = [];

  const pickup = validateDateTimeInBusinessHours(startDate, businessHours, timezone);
  if (!pickup.valid && pickup.reason) {
    errors.push(`pickup_${pickup.reason}`);
  }

  const dropoff = validateDateTimeInBusinessHours(endDate, businessHours, timezone);
  if (!dropoff.valid && dropoff.reason) {
    errors.push(`return_${dropoff.reason}`);
  }

  return { valid: errors.length === 0, errors };
}

/** The store columns availability depends on. */
export interface AvailabilityStore {
  id: string;
  settings: StoreSettings | null;
}

/**
 * Which store a storefront service works on: the row a procedure already
 * loaded into its context, or a slug for callers outside oRPC (route
 * handlers, marketplace, advisor tools) that still resolve it here.
 */
export type StorefrontStoreRef =
  | { store: AvailabilityStore; storeSlug?: undefined }
  | { storeSlug: string; store?: undefined };

/**
 * Per-request cache of availability computations keyed by store, period and
 * product set. In-flight promises are shared, so two services asking for the
 * same period in one request run the queries once.
 */
export type AvailabilityMemo = Map<string, Promise<AvailabilityResponse>>;

export const createAvailabilityMemo = (): AvailabilityMemo => new Map();

export async function loadAvailabilityStore(storeSlug: string): Promise<AvailabilityStore> {
  const store = await db.query.stores.findFirst({
    columns: { id: true, settings: true },
    where: eq(stores.slug, storeSlug),
  });

  if (!store) {
    throw new ApiServiceError("NOT_FOUND", "errors.storeNotFound");
  }

  return store;
}

export async function resolveStorefrontStore(ref: StorefrontStoreRef): Promise<AvailabilityStore> {
  return ref.store ?? loadAvailabilityStore(ref.storeSlug);
}

type GetStorefrontAvailabilityParams = StorefrontStoreRef & {
  startDate: string;
  endDate: string;
  productIds?: string[];
  memo?: AvailabilityMemo;
};

function getAvailabilityMemoKey(params: {
  storeId: string;
  startDate: string;
  endDate: string;
  productIds?: string[];
}): string {
  const productKey = params.productIds ? [...params.productIds].sort().join(",") : "*";
  return `${params.storeId}|${params.startDate}|${params.endDate}|${productKey}`;
}

export async function getStorefrontAvailability(
  params: GetStorefrontAvailabilityParams,
): Promise<AvailabilityResponse> {
  const { startDate: startDateStr, endDate: endDateStr, productIds, memo } = params;

  const startDate = new Date(startDateStr);
  const endDate = new Date(endDateStr);

  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    throw new ApiServiceError("BAD_REQUEST", "errors.invalidData");
  }

  if (endDate <= startDate) {
    throw new ApiServiceError("BAD_REQUEST", "errors.invalidData");
  }

  const store = await resolveStorefrontStore(params);

  if (!memo) {
    return computeStorefrontAvailability({
      store,
      startDate,
      endDate,
      startDateStr,
      endDateStr,
      productIds,
    });
  }

  const memoKey = getAvailabilityMemoKey({
    storeId: store.id,
    startDate: startDateStr,
    endDate: endDateStr,
    productIds,
  });
  const pending = memo.get(memoKey);
  if (pending) {
    return pending;
  }

  const computation = computeStorefrontAvailability({
    store,
    startDate,
    endDate,
    startDateStr,
    endDateStr,
    productIds,
  });
  memo.set(memoKey, computation);
  return computation;
}

async function computeStorefrontAvailability(params: {
  store: AvailabilityStore;
  startDate: Date;
  endDate: Date;
  startDateStr: string;
  endDateStr: string;
  productIds?: string[];
}): Promise<AvailabilityResponse> {
  const { store, startDate, endDate, startDateStr, endDateStr, productIds } = params;

  const timezone = normalizeTimezone(store.settings?.timezone);

  const businessHoursValidation = validateRentalPeriod(
    startDate,
    endDate,
    store.settings?.businessHours,
    timezone,
  );

  const advanceNoticeMinutes = store.settings?.advanceNoticeMinutes || 0;
  const minimumStartTime = getMinStartDateTime(advanceNoticeMinutes);
  const advanceNoticeValidation = {
    valid: startDate >= minimumStartTime,
    minimumStartTime: minimumStartTime.toISOString(),
    advanceNoticeMinutes,
  };

  const productsWhere = productIds?.length
    ? and(
        eq(products.storeId, store.id),
        eq(products.status, "active"),
        inArray(products.id, productIds),
      )
    : and(eq(products.storeId, store.id), eq(products.status, "active"));

  const storeProducts = await db.query.products.findMany({
    where: productsWhere,
  });

  if (storeProducts.length === 0) {
    return {
      products: [],
      period: { startDate: startDateStr, endDate: endDateStr },
      businessHoursValidation,
      advanceNoticeValidation,
    };
  }

  const requestedProductIds = storeProducts.map((product) => product.id);
  const requiredAccessoryLinks = await db
    .select({
      parentProductId: productAccessories.productId,
      accessoryProductId: productAccessories.accessoryId,
      quantity: productAccessories.quantity,
    })
    .from(productAccessories)
    .innerJoin(products, eq(productAccessories.productId, products.id))
    .where(
      and(
        eq(products.storeId, store.id),
        eq(productAccessories.required, true),
        inArray(productAccessories.productId, requestedProductIds),
      ),
    );
  const requestedProductIdSet = new Set(requestedProductIds);
  const additionalAccessoryIds = [
    ...new Set(
      requiredAccessoryLinks
        .map((link) => link.accessoryProductId)
        .filter((productId) => !requestedProductIdSet.has(productId)),
    ),
  ];
  const additionalAccessoryProducts =
    additionalAccessoryIds.length > 0
      ? await db.query.products.findMany({
          where: and(
            eq(products.storeId, store.id),
            eq(products.status, "active"),
            inArray(products.id, additionalAccessoryIds),
          ),
        })
      : [];
  const productsForAvailability = [...storeProducts, ...additionalAccessoryProducts];

  const turnoverBufferMinutes = store.settings?.turnoverBufferMinutes ?? 0;
  const blockingStatuses = getBlockingReservationStatuses(
    store.settings?.pendingBlocksAvailability ?? true,
  );

  const overlappingReservations = await db.query.reservations.findMany({
    where: and(
      eq(reservations.storeId, store.id),
      inArray(reservations.status, blockingStatuses),
      buildReservationAvailabilityPredicate(db),
      buildReservationOverlapPredicate({
        start: startDate,
        end: endDate,
        turnoverBufferMinutes,
      }),
    ),
    with: {
      activity: { columns: { metadata: true } },
      items: {
        with: {
          assignedUnits: true,
          returns: ACTIVE_RETURNS,
        },
      },
    },
  });

  const trackedProductIds = productsForAvailability
    .filter((product) => product.trackUnits)
    .map((product) => product.id);
  const trackedUnits =
    trackedProductIds.length > 0
      ? await db
          .select({
            id: productUnits.id,
          })
          .from(productUnits)
          .where(inArray(productUnits.productId, trackedProductIds))
      : [];
  const availableUnits =
    trackedProductIds.length > 0
      ? await db
          .select({
            id: productUnits.id,
            productId: productUnits.productId,
            combinationKey: productUnits.combinationKey,
            attributes: productUnits.attributes,
          })
          .from(productUnits)
          .where(
            and(
              inArray(productUnits.productId, trackedProductIds),
              buildUnitRentableDuringPredicate(db, startDate, endDate),
            ),
          )
      : [];
  const availableUnitIds = new Set(availableUnits.map((unit) => unit.id));
  const excludedProductUnitIds = new Set(
    trackedUnits.filter((unit) => !availableUnitIds.has(unit.id)).map((unit) => unit.id),
  );
  const excludedUnitInfo = await loadExcludedUnitInfo(db, excludedProductUnitIds);

  const { reservedByProduct, reservedByProductCombination } = computeReservedNetOfExcludedUnits({
    reservations: overlappingReservations,
    startDate,
    endDate,
    turnoverBufferMinutes,
    excludedProductUnitIds,
    excludedUnitInfo,
    consumableProductIds: new Set(
      productsForAvailability
        .filter((product) => product.stockKind === "consumable")
        .map((product) => product.id),
    ),
    combinationKeyByUnitId: new Map(availableUnits.map((unit) => [unit.id, unit.combinationKey])),
  });
  const consumableReservedByProduct = await loadConsumableReservedQuantities(db, {
    storeId: store.id,
    productIds: productsForAvailability
      .filter((product) => product.stockKind === "consumable")
      .map((product) => product.id),
    blockingStatuses,
  });
  for (const [productId, reservedQuantity] of consumableReservedByProduct) {
    reservedByProduct.set(productId, reservedQuantity);
  }

  const combinationsByProduct = new Map<
    string,
    Map<string, { totalQuantity: number; selectedAttributes: UnitAttributes }>
  >();
  const axesByProductId = new Map(
    productsForAvailability.map((product) => [
      product.id,
      Array.isArray(product.bookingAttributeAxes)
        ? (product.bookingAttributeAxes as BookingAttributeAxis[])
        : [],
    ]),
  );

  for (const unit of availableUnits) {
    const productMap = combinationsByProduct.get(unit.productId) || new Map();
    const combinationKey = unit.combinationKey || DEFAULT_COMBINATION_KEY;
    const current = productMap.get(combinationKey);
    // Only the product's current axes describe a combination: a value left
    // on a unit for an axis the product no longer has must not be exposed.
    // A product that declares none sells by the values on its units (the
    // storefront infers its axes from them), so those are kept as they are.
    const axes = axesByProductId.get(unit.productId) ?? [];
    const selectedAttributes =
      axes.length > 0
        ? canonicalizeAttributes(axes, unit.attributes as UnitAttributes | null)
        : ((unit.attributes || {}) as UnitAttributes);

    if (!current) {
      productMap.set(combinationKey, { totalQuantity: 1, selectedAttributes });
    } else {
      current.totalQuantity += 1;
      if (Object.keys(current.selectedAttributes).length === 0) {
        current.selectedAttributes = selectedAttributes;
      }
      productMap.set(combinationKey, current);
    }

    combinationsByProduct.set(unit.productId, productMap);
  }

  const productAvailability: ProductAvailability[] = productsForAvailability.map((product) => {
    if (!product.trackUnits) {
      const reservedQuantity = reservedByProduct.get(product.id) || 0;
      const availableQuantity = getAvailableStockQuantity({
        stockKind: product.stockKind,
        totalQuantity: product.quantity,
        reservedQuantity,
      });

      let status: ProductAvailability["status"] = "available";
      if (availableQuantity === 0) {
        status = "unavailable";
      } else if (availableQuantity !== null && availableQuantity < product.quantity) {
        status = "limited";
      }

      return {
        productId: product.id,
        totalQuantity: product.stockKind === "untracked" ? null : product.quantity,
        reservedQuantity: product.stockKind === "untracked" ? 0 : reservedQuantity,
        availableQuantity,
        status,
        ...(product.stockKind === "consumable" && availableQuantity === 0
          ? { reason: "out_of_stock" }
          : {}),
      };
    }

    const productCombinations = combinationsByProduct.get(product.id) || new Map();
    const axes = Array.isArray(product.bookingAttributeAxes)
      ? (product.bookingAttributeAxes as BookingAttributeAxis[])
      : [];
    const combinations: CombinationAvailability[] = [];
    const totalQuantity = [...productCombinations.values()].reduce(
      (sum, combinationData) => sum + combinationData.totalQuantity,
      0,
    );
    const productReservedQuantity = reservedByProduct.get(product.id) || 0;
    const productAvailableQuantity = Math.max(0, totalQuantity - productReservedQuantity);

    for (const [combinationKey, combinationData] of productCombinations.entries()) {
      const reservedQuantity =
        reservedByProductCombination.get(
          getProductCombinationAvailabilityKey(product.id, combinationKey),
        ) || 0;
      // Lines booked without a choice (before the product had axes, or with
      // no combination at all) are served by any unit and only count on the
      // product. The product's remaining stock caps every combination so
      // those units are never offered twice.
      const availableQuantity = Math.min(
        Math.max(0, combinationData.totalQuantity - reservedQuantity),
        productAvailableQuantity,
      );

      let status: CombinationAvailability["status"] = "available";
      if (availableQuantity === 0) {
        status = "unavailable";
      } else if (availableQuantity < combinationData.totalQuantity) {
        status = "limited";
      }

      combinations.push({
        combinationKey,
        selectedAttributes: combinationData.selectedAttributes || {},
        totalQuantity: combinationData.totalQuantity,
        reservedQuantity,
        availableQuantity,
        status,
      });
    }

    combinations.sort((a, b) => {
      const sortA = getDeterministicCombinationSortValue(axes, a.selectedAttributes);
      const sortB = getDeterministicCombinationSortValue(axes, b.selectedAttributes);
      return sortA.localeCompare(sortB, "en");
    });
    const combinationsByKey = Object.fromEntries(
      combinations.map((combination) => [combination.combinationKey, combination]),
    );

    let status: ProductAvailability["status"] = "available";
    if (productAvailableQuantity === 0) {
      status = "unavailable";
    } else if (productAvailableQuantity < totalQuantity) {
      status = "limited";
    }

    return {
      productId: product.id,
      totalQuantity,
      reservedQuantity: productReservedQuantity,
      availableQuantity: productAvailableQuantity,
      status,
      combinations,
      combinationsByKey,
    };
  });

  const availabilityByProductId = new Map(
    productAvailability.map((availability) => [availability.productId, availability]),
  );
  for (const link of requiredAccessoryLinks) {
    const parentAvailability = availabilityByProductId.get(link.parentProductId);
    const accessoryAvailability = availabilityByProductId.get(link.accessoryProductId);
    if (!parentAvailability || !accessoryAvailability) {
      if (parentAvailability) {
        parentAvailability.availableQuantity = 0;
        parentAvailability.status = "unavailable";
        parentAvailability.reason = "required_accessory_out_of_stock";
      }
      continue;
    }

    const requiredPerParent = Math.max(1, link.quantity);
    const accessoryCapacity = divideStockQuantityLimit(
      accessoryAvailability.availableQuantity,
      requiredPerParent,
    );
    if (
      accessoryCapacity === null ||
      (parentAvailability.availableQuantity !== null &&
        accessoryCapacity >= parentAvailability.availableQuantity)
    ) {
      continue;
    }

    parentAvailability.availableQuantity = accessoryCapacity;
    parentAvailability.status = accessoryCapacity === 0 ? "unavailable" : "limited";
    if (accessoryCapacity === 0) {
      parentAvailability.reason = "required_accessory_out_of_stock";
    }
  }

  return {
    products: productAvailability.filter((availability) =>
      requestedProductIdSet.has(availability.productId),
    ),
    period: { startDate: startDateStr, endDate: endDateStr },
    businessHoursValidation,
    advanceNoticeValidation,
  };
}

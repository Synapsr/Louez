import {
  isReservationChangeBusyError,
  reservationActivity,
  reservationItemUnits,
  reservationItems,
  reservations,
  runReservationOnlyChange,
  toWholeSeconds,
  users,
  type ReservationActor,
  type Transaction,
} from "@louez/db";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  RESERVATION_PREPARABLE_STATUSES,
  reservationErrors,
  type PreparationClearedReason,
  type ReservationStatus,
  type SetReservationPreparedOutput,
} from "../contracts/reservations";
import type { Transport } from "../platform/actor";
import { sha256, stableStringify } from "../platform/hash";
import type { ApiEventStore, ApiPorts } from "../platform/ports";

/**
 * The "Prepared" flag of a reservation: the team marks a confirmed
 * reservation ready for pickup, and the flag records who and when
 * (`reservations.prepared_at`, `prepared_by`), apart from its status. It is
 * the store's choice (`reservationPreparationEnabled`, off by default).
 *
 * A mark describes the reservation as it stood: every writer that changes
 * what a preparation covers before pickup (its lines, its assigned units, its
 * dates, a required detail) clears it in its own transaction, through
 * `clearReservationPreparation`, and the history says why. A required detail
 * is no column of the reservation: its writers count each change on it
 * (`details_revision`, `recordDetailsChange`), so the preparation token, read
 * with the reservation, changes with it. The mark and the clearing both hold
 * the reservation's row lock, so neither is lost to the other.
 */

const PREPARABLE: readonly ReservationStatus[] = RESERVATION_PREPARABLE_STATUSES;

const isPreparable = (status: ReservationStatus) => PREPARABLE.includes(status);

/** The history's actor, as a status change records it. */
const activityActor = (transport: Transport): ReservationActor =>
  transport === "rpc" ? "store_user" : transport === "mcp" ? "mcp" : "api";

/**
 * What a preparation covers: the window, each line with its choice and its
 * units, and the count of changes of its required details.
 */
export interface PreparedContent {
  /** A token read in another status never marks it: one read before its confirmation included. */
  status: ReservationStatus;
  startDate: Date;
  endDate: Date;
  detailsRevision: number;
  items: ReadonlyArray<{
    id: string;
    productId: string | null;
    isCustomItem: boolean;
    quantity: number;
    combinationKey: string | null;
    selectedAttributes: Record<string, string> | null;
    productSnapshot: { name: string };
    assignedUnits: ReadonlyArray<{ productUnitId: string | null; identifierSnapshot: string }>;
  }>;
}

/** What a preparation covers, by part: a write that changes one tells which. */
interface PreparationBasis {
  dates: string;
  items: string;
  units: string;
  details: number;
}

/**
 * Each part as text: the window; each line by its product and choice (a
 * custom line by its name) and quantity; each line's units; and the required
 * details' revision. The same content gives the same parts.
 */
function preparationBasis(content: PreparedContent): PreparationBasis {
  const lines = [...content.items].sort((a, b) => a.id.localeCompare(b.id, "en"));
  return {
    dates: stableStringify([content.startDate.getTime(), content.endDate.getTime()]),
    items: stableStringify(
      lines.map((item) => ({
        id: item.id,
        productId: item.productId,
        name: item.isCustomItem ? item.productSnapshot.name : null,
        quantity: item.quantity,
        combinationKey: item.combinationKey,
        selectedAttributes: item.selectedAttributes,
      })),
    ),
    units: stableStringify(
      lines.map((item) => [
        item.id,
        item.assignedUnits
          .map((unit) => unit.productUnitId ?? unit.identifierSnapshot)
          .sort((a, b) => a.localeCompare(b, "en")),
      ]),
    ),
    details: content.detailsRevision,
  };
}

/**
 * The reservation's content as a short token: the same status, dates,
 * lines, units and required details give the same token (`reservations.get`
 * gives it, a mark compares it).
 */
export function preparationToken(content: PreparedContent): string {
  return sha256(stableStringify({ status: content.status, ...preparationBasis(content) })).slice(
    0,
    32,
  );
}

/** The lines and units of a reservation, read in the caller's transaction. */
async function readPreparedContent(
  tx: Transaction,
  reservation: {
    id: string;
    status: ReservationStatus;
    startDate: Date;
    endDate: Date;
    detailsRevision: number;
  },
): Promise<PreparedContent> {
  const lines = await tx
    .select({
      id: reservationItems.id,
      productId: reservationItems.productId,
      isCustomItem: reservationItems.isCustomItem,
      quantity: reservationItems.quantity,
      combinationKey: reservationItems.combinationKey,
      selectedAttributes: reservationItems.selectedAttributes,
      productSnapshot: reservationItems.productSnapshot,
    })
    .from(reservationItems)
    .where(eq(reservationItems.reservationId, reservation.id))
    .orderBy(asc(reservationItems.id));
  const units =
    lines.length > 0
      ? await tx
          .select({
            reservationItemId: reservationItemUnits.reservationItemId,
            productUnitId: reservationItemUnits.productUnitId,
            identifierSnapshot: reservationItemUnits.identifierSnapshot,
          })
          .from(reservationItemUnits)
          .where(
            inArray(
              reservationItemUnits.reservationItemId,
              lines.map((line) => line.id),
            ),
          )
      : [];
  return {
    status: reservation.status,
    startDate: reservation.startDate,
    endDate: reservation.endDate,
    detailsRevision: reservation.detailsRevision,
    items: lines.map((line) => ({
      ...line,
      assignedUnits: units.filter((unit) => unit.reservationItemId === line.id),
    })),
  };
}

/** Who marks or unmarks, on which store, and where the page refresh goes. */
export interface PreparationCaller {
  storeId: string;
  /** The signed-in user, or the owner of the key or grant: recorded as who marked it. */
  userId: string | null;
  transport: Transport;
  /** The store's setting, `reservationPreparationEnabled`. */
  enabled: boolean;
  store: ApiEventStore;
  ports: Pick<ApiPorts, "afterCommit">;
}

type PreparationOutcome =
  | { kind: "not_found" }
  | { kind: "refused"; error: Error }
  | { kind: "done"; result: Omit<SetReservationPreparedOutput, "links"> };

/**
 * Marks a confirmed reservation prepared, or clears the mark, as the team
 * asks. A reservation already as asked is left as it is (`changed: false`).
 * With `preparationToken`, a mark is refused when the reservation's dates,
 * lines or units changed since that token was read. Runs under the
 * reservation's row lock, in the order of the reservation writers.
 */
export async function setReservationPrepared(
  caller: PreparationCaller,
  input: { id: string; prepared: boolean; preparationToken?: string },
): Promise<Omit<SetReservationPreparedOutput, "links">> {
  const { storeId } = caller;
  let outcome: PreparationOutcome;
  try {
    outcome = await runReservationOnlyChange(
      { reservationId: input.id, storeId },
      async (tx): Promise<PreparationOutcome> => {
        const [locked] = await tx
          .select({
            id: reservations.id,
            number: reservations.number,
            status: reservations.status,
            startDate: reservations.startDate,
            endDate: reservations.endDate,
            detailsRevision: reservations.detailsRevision,
            preparedAt: reservations.preparedAt,
            preparedBy: reservations.preparedBy,
          })
          .from(reservations)
          .where(and(eq(reservations.id, input.id), eq(reservations.storeId, storeId)));
        if (!locked) return { kind: "not_found" };
        if (!caller.enabled) {
          return { kind: "refused", error: reservationErrors.preparationDisabled(input.id) };
        }
        if (!isPreparable(locked.status)) {
          return {
            kind: "refused",
            error: reservationErrors.notPreparable(input.id, locked.status),
          };
        }

        // A token read before a change is refused, even once someone else marked it.
        if (
          input.prepared &&
          input.preparationToken !== undefined &&
          preparationToken(await readPreparedContent(tx, locked)) !== input.preparationToken
        ) {
          return { kind: "refused", error: reservationErrors.preparationChanged(input.id) };
        }
        const prepared = locked.preparedAt !== null;
        if (prepared === input.prepared) {
          return {
            kind: "done",
            result: {
              id: locked.id,
              number: locked.number,
              prepared,
              preparedAt: locked.preparedAt,
              preparedBy: await preparerOf(tx, locked.preparedBy),
              changed: false,
            },
          };
        }

        // As the row stores it, to the second.
        const now = toWholeSeconds(new Date());
        const preparedAt = input.prepared ? now : null;
        const preparedBy = input.prepared ? caller.userId : null;
        await tx
          .update(reservations)
          .set({ preparedAt, preparedBy, updatedAt: now })
          .where(and(eq(reservations.id, input.id), eq(reservations.storeId, storeId)));
        const actor = activityActor(caller.transport);
        await tx.insert(reservationActivity).values({
          id: nanoid(),
          reservationId: input.id,
          userId: caller.userId,
          activityType: input.prepared ? "prepared" : "preparation_cleared",
          metadata: input.prepared
            ? { actor }
            : { actor, reason: "unmarked" satisfies PreparationClearedReason },
          createdAt: now,
        });
        return {
          kind: "done",
          result: {
            id: locked.id,
            number: locked.number,
            prepared: input.prepared,
            preparedAt,
            preparedBy: await preparerOf(tx, preparedBy),
            changed: true,
          },
        };
      },
    );
  } catch (error) {
    if (isReservationChangeBusyError(error)) throw reservationErrors.busy(input.id);
    throw error;
  }

  if (outcome.kind === "not_found") throw reservationErrors.notFound(input.id);
  if (outcome.kind === "refused") throw outcome.error;
  if (outcome.result.changed) {
    try {
      caller.ports.afterCommit({
        type: "reservation.preparationChanged",
        store: caller.store,
        reservationId: input.id,
      });
    } catch (error) {
      console.error("A reservation effect failed after its commit:", error);
    }
  }
  return outcome.result;
}

/** Who marked it: the user's id, and their name while the account exists. */
async function preparerOf(tx: Transaction, userId: string | null) {
  if (!userId) return null;
  const [user] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userId));
  return { id: userId, name: user?.name ?? null };
}

/**
 * Clears the mark of the reservations among `reservationIds` that are marked
 * prepared and not yet picked up, and records why in each one's history.
 * Runs in the writer's transaction, which holds the reservations' row locks
 * or takes them here. Returns the ids it cleared.
 */
export async function clearReservationPreparation(
  tx: Transaction,
  params: {
    storeId: string;
    reservationIds: readonly string[];
    reason: Exclude<PreparationClearedReason, "unmarked">;
    /** The user whose change clears it, when one is known. */
    userId: string | null;
  },
): Promise<string[]> {
  const ids = [...new Set(params.reservationIds)];
  if (ids.length === 0) return [];
  const marked = await tx
    .select({ id: reservations.id })
    .from(reservations)
    .where(
      and(
        eq(reservations.storeId, params.storeId),
        inArray(reservations.id, ids),
        isNotNull(reservations.preparedAt),
        inArray(reservations.status, [...PREPARABLE]),
      ),
    )
    .orderBy(asc(reservations.id))
    .for("update");
  if (marked.length === 0) return [];

  const cleared = marked.map((row) => row.id);
  await tx
    .update(reservations)
    .set({ preparedAt: null, preparedBy: null })
    .where(and(eq(reservations.storeId, params.storeId), inArray(reservations.id, cleared)));
  await tx.insert(reservationActivity).values(
    cleared.map((reservationId) => ({
      id: nanoid(),
      reservationId,
      userId: params.userId,
      activityType: "preparation_cleared" as const,
      metadata: { reason: params.reason },
    })),
  );
  return cleared;
}

/**
 * What a preparation covers, read under the reservation's lock before a write
 * that may change its lines, units or dates. Null when the reservation is not
 * marked prepared before pickup: there is nothing to clear then.
 */
export async function readMarkedPreparation(
  tx: Transaction,
  storeId: string,
  reservationId: string,
): Promise<PreparationBasis | null> {
  const [row] = await tx
    .select({
      id: reservations.id,
      status: reservations.status,
      startDate: reservations.startDate,
      endDate: reservations.endDate,
      detailsRevision: reservations.detailsRevision,
      preparedAt: reservations.preparedAt,
    })
    .from(reservations)
    .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)));
  if (!row || row.preparedAt === null || !isPreparable(row.status)) return null;
  return preparationBasis(await readPreparedContent(tx, row));
}

/**
 * After the write: clears the mark when its lines, units or dates differ
 * from `before` (`readMarkedPreparation`), with the first part that changed
 * as the reason. A write that left them as they were keeps it.
 */
export async function clearChangedPreparation(
  tx: Transaction,
  params: {
    storeId: string;
    reservationId: string;
    before: PreparationBasis | null;
    userId: string | null;
  },
): Promise<void> {
  if (!params.before) return;
  const [row] = await tx
    .select({
      id: reservations.id,
      status: reservations.status,
      startDate: reservations.startDate,
      endDate: reservations.endDate,
      detailsRevision: reservations.detailsRevision,
    })
    .from(reservations)
    .where(
      and(eq(reservations.id, params.reservationId), eq(reservations.storeId, params.storeId)),
    );
  if (!row) return;
  const after = preparationBasis(await readPreparedContent(tx, row));
  const reason =
    after.items !== params.before.items
      ? "items_changed"
      : after.units !== params.before.units
        ? "units_changed"
        : after.dates !== params.before.dates
          ? "dates_changed"
          : after.details !== params.before.details
            ? "details_changed"
            : null;
  if (!reason) return;
  await clearReservationPreparation(tx, {
    storeId: params.storeId,
    reservationIds: [params.reservationId],
    reason,
    userId: params.userId,
  });
}

/**
 * A required detail of these reservations changed (a field of their
 * customer's record, a detail of a rented unit): each confirmed one, the only
 * status a mark is made in, counts it (`details_revision`), so a preparation
 * token read before is refused, and the ones marked prepared lose the mark,
 * with the reason in their history. Runs in the writer's transaction, which holds the
 * reservations' row locks or takes them here. Returns the ids it cleared.
 */
export async function recordDetailsChange(
  tx: Transaction,
  params: { storeId: string; reservationIds: readonly string[] },
): Promise<string[]> {
  const ids = [...new Set(params.reservationIds)];
  if (ids.length === 0) return [];
  await tx
    .update(reservations)
    .set({ detailsRevision: sql`${reservations.detailsRevision} + 1` })
    .where(
      and(
        eq(reservations.storeId, params.storeId),
        inArray(reservations.id, ids),
        inArray(reservations.status, [...PREPARABLE]),
      ),
    );
  return clearReservationPreparation(tx, {
    storeId: params.storeId,
    reservationIds: ids,
    reason: "details_changed",
    userId: null,
  });
}

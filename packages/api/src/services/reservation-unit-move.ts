import {
  buildUnitRentableDuringPredicate,
  db,
  findBusyUnitIds,
  getBlockingReservationStatuses,
  lockReservationInTransaction,
  productUnitEvents,
  productUnits,
  products,
  reservationActivity,
  reservationItemUnits,
  reservationItems,
  reservations,
  runReservationTransaction,
  type ReservationTransaction,
  type Transaction,
} from "@louez/db";
import type { StoreSettings } from "@louez/types";
import type { ReassignReservationItemUnitInput } from "@louez/validations";
import { and, eq, inArray, not } from "drizzle-orm";
import { nanoid } from "nanoid";

import { itemUnitErrors } from "../contracts/reservation-actions";
import { lockReservationProducts, reserveInventory } from "./reservation-inventory";
import { clearReservationPreparation } from "./reservation-preparation";
import { ACTIVE_RETURNS } from "./returned-stock";
import { resolveUnitAssignmentScope, unitMatchesAssignmentScope } from "./unit-availability";
import { buildUnitEvent } from "./unit-mutations";

/**
 * Moves a reservation line from one of its units to another, from the product
 * page: a unit going out of service gives its bookings to its replacements.
 * Answers the reservation and the product it touched.
 */
export async function reassignReservationItemUnit(
  {
    store,
    actorUserId,
  }: {
    store: { id: string; settings: StoreSettings | null };
    actorUserId: string;
  },
  input: ReassignReservationItemUnitInput,
): Promise<{ reservationId: string; productId: string }> {
  if (input.fromUnitId === input.toUnitId) throw itemUnitErrors.sameUnit();
  const storeId = store.id;

  const [item] = await db
    .select({
      id: reservationItems.id,
      productId: reservationItems.productId,
      reservationId: reservationItems.reservationId,
    })
    .from(reservationItems)
    .innerJoin(reservations, eq(reservationItems.reservationId, reservations.id))
    .where(and(eq(reservationItems.id, input.reservationItemId), eq(reservations.storeId, storeId)))
    .limit(1);
  if (!item || !item.productId) throw itemUnitErrors.notFound();

  const eventPayload = {
    reservationId: item.reservationId,
    reservationItemId: item.id,
  };
  const blockingStatuses = getBlockingReservationStatuses(
    store.settings?.pendingBlocksAvailability ?? true,
  );
  const turnoverBufferMinutes = store.settings?.turnoverBufferMinutes ?? 0;

  const reassignUnit = async (tx: Transaction, owner: ReservationTransaction) => {
    // Locks come first, in the lock order of every reservation writer: the
    // reservation's products by id, then the reservation, then the units by
    // id. The owner entry runs READ COMMITTED, so every validation below,
    // under these locks, reads the latest commit.
    await lockReservationInTransaction(owner, {
      reservationId: item.reservationId,
      storeId,
    });
    const [lockedReservation] = await tx
      .select({ id: reservations.id })
      .from(reservations)
      .where(and(eq(reservations.id, item.reservationId), eq(reservations.storeId, storeId)));

    if (!lockedReservation) {
      return { refusal: itemUnitErrors.notFound() };
    }

    const sortedLockUnitIds = [...new Set([input.fromUnitId, input.toUnitId])].sort((a, b) =>
      a.localeCompare(b, "en"),
    );

    await tx
      .select({ id: productUnits.id })
      .from(productUnits)
      .where(inArray(productUnits.id, sortedLockUnitIds))
      .orderBy(productUnits.id)
      .for("update");

    const [currentItem] = await tx
      .select({
        id: reservationItems.id,
        productId: reservationItems.productId,
        combinationKey: reservationItems.combinationKey,
        selectedAttributes: reservationItems.selectedAttributes,
        quantity: reservationItems.quantity,
        reservationId: reservationItems.reservationId,
        startDate: reservations.startDate,
        endDate: reservations.endDate,
      })
      .from(reservationItems)
      .innerJoin(reservations, eq(reservationItems.reservationId, reservations.id))
      .where(
        and(eq(reservationItems.id, input.reservationItemId), eq(reservations.storeId, storeId)),
      )
      .limit(1);

    if (!currentItem || !currentItem.productId) {
      return { refusal: itemUnitErrors.notFound() };
    }

    // A line of the reservation found under its lock: its product is one the
    // lock above holds already.
    const lockedProductsById = await lockReservationProducts(tx, storeId, [currentItem.productId]);

    const units = await tx
      .select({
        id: productUnits.id,
        productId: productUnits.productId,
        identifier: productUnits.identifier,
        combinationKey: productUnits.combinationKey,
        attributes: productUnits.attributes,
        lifecycleStatus: productUnits.lifecycleStatus,
      })
      .from(productUnits)
      .innerJoin(products, eq(productUnits.productId, products.id))
      .where(and(inArray(productUnits.id, sortedLockUnitIds), eq(products.storeId, storeId)));

    const fromUnit = units.find((unit) => unit.id === input.fromUnitId);
    const toUnit = units.find((unit) => unit.id === input.toUnitId);

    if (!fromUnit || !toUnit) {
      return { refusal: itemUnitErrors.unitsInvalid(toUnit ? undefined : [input.toUnitId]) };
    }

    if (
      fromUnit.productId !== currentItem.productId ||
      toUnit.productId !== currentItem.productId
    ) {
      return { refusal: itemUnitErrors.otherProduct([toUnit.id]) };
    }

    if (toUnit.lifecycleStatus !== "active") {
      return { refusal: itemUnitErrors.unitsInvalid([toUnit.id]) };
    }

    // The replacement must be able to serve the line: its exact combination,
    // or any unit matching what a pooled line did choose.
    const assignmentScope = currentItem.productId
      ? await resolveUnitAssignmentScope(tx, {
          productId: currentItem.productId,
          combinationKey: currentItem.combinationKey,
          selectedAttributes: currentItem.selectedAttributes,
        })
      : null;

    if (
      assignmentScope &&
      !unitMatchesAssignmentScope(assignmentScope, {
        combinationKey: toUnit.combinationKey,
        attributes: toUnit.attributes,
      })
    ) {
      return { refusal: itemUnitErrors.otherCombination([toUnit.id]) };
    }

    const [existingAssignment] = await tx
      .select({ id: reservationItemUnits.id })
      .from(reservationItemUnits)
      .where(
        and(
          eq(reservationItemUnits.reservationItemId, currentItem.id),
          eq(reservationItemUnits.productUnitId, fromUnit.id),
        ),
      )
      .limit(1);

    if (!existingAssignment) {
      return { refusal: itemUnitErrors.notFound() };
    }

    // A unit that came back stays on its line while its return stands
    // (S7): it is not moved, and it holds nothing in the check below.
    const standing = await tx.query.reservationItems.findFirst({
      where: eq(reservationItems.id, currentItem.id),
      columns: { id: true },
      with: { returns: ACTIVE_RETURNS },
    });
    const returnedUnitIds = new Set(
      (standing?.returns ?? []).flatMap((entry) =>
        entry.units.flatMap((unit) => (unit.productUnitId ? [unit.productUnitId] : [])),
      ),
    );
    if (returnedUnitIds.has(fromUnit.id)) {
      return { refusal: itemUnitErrors.returned([fromUnit.id]) };
    }

    // A pooled line may move to a unit of another combination, as long as
    // that combination keeps enough stock for the lines that booked it
    // specifically. Checked under the product lock, like a checkout.
    if (assignmentScope?.combinationKey === null && currentItem.productId) {
      const heldAssignments = await tx
        .select({ productUnitId: reservationItemUnits.productUnitId })
        .from(reservationItemUnits)
        .where(eq(reservationItemUnits.reservationItemId, currentItem.id));
      const nextUnitIds = heldAssignments
        .flatMap((assignment) =>
          assignment.productUnitId &&
          assignment.productUnitId !== fromUnit.id &&
          !returnedUnitIds.has(assignment.productUnitId)
            ? [assignment.productUnitId]
            : [],
        )
        .concat(toUnit.id);
      const productId = currentItem.productId;
      const checkStock = (bufferMinutes: number) =>
        reserveInventory({
          tx,
          storeId,
          lockedProductsById,
          lines: [
            {
              lineId: currentItem.id,
              productId,
              // Only the units held after the move are checked: a line
              // booked with an explicit overbooking keeps its remainder.
              quantity: nextUnitIds.length,
              selectedAttributes: currentItem.selectedAttributes ?? undefined,
              combinationKey: currentItem.combinationKey,
              assignedUnitIds: nextUnitIds,
              pooled: true,
            },
          ],
          window: { start: currentItem.startDate, end: currentItem.endDate },
          turnoverBufferMinutes: bufferMinutes,
          blockingStatuses,
          excludeReservationItemIds: [currentItem.id],
          skipConsumableCheck: true,
          skipRequiredAccessoryCheck: true,
        });
      const strictStock = await checkStock(0);
      if (!strictStock.ok) {
        return { refusal: itemUnitErrors.unitsInvalid([toUnit.id]) };
      }
      if (!input.overrideTurnoverBuffer && turnoverBufferMinutes > 0) {
        const bufferedStock = await checkStock(turnoverBufferMinutes);
        if (!bufferedStock.ok) {
          return { refusal: itemUnitErrors.bufferConflict([toUnit.id]) };
        }
      }
    }

    const [duplicateAssignment] = await tx
      .select({ id: reservationItemUnits.id })
      .from(reservationItemUnits)
      .where(
        and(
          eq(reservationItemUnits.reservationItemId, currentItem.id),
          eq(reservationItemUnits.productUnitId, toUnit.id),
        ),
      )
      .limit(1);

    if (duplicateAssignment) {
      return { refusal: itemUnitErrors.unitsInvalid([toUnit.id]) };
    }

    const [siblingAssignment] = await tx
      .select({ id: reservationItemUnits.id })
      .from(reservationItemUnits)
      .innerJoin(reservationItems, eq(reservationItemUnits.reservationItemId, reservationItems.id))
      .where(
        and(
          eq(reservationItems.reservationId, currentItem.reservationId),
          not(eq(reservationItemUnits.reservationItemId, currentItem.id)),
          eq(reservationItemUnits.productUnitId, toUnit.id),
        ),
      )
      .limit(1);

    if (siblingAssignment) {
      return { refusal: itemUnitErrors.unitsInvalid([toUnit.id]) };
    }

    const rentableUnits = await tx
      .select({ id: productUnits.id })
      .from(productUnits)
      .where(
        and(
          eq(productUnits.id, toUnit.id),
          buildUnitRentableDuringPredicate(tx, currentItem.startDate, currentItem.endDate),
        ),
      );
    if (rentableUnits.length === 0) {
      return { refusal: itemUnitErrors.unitsInvalid([toUnit.id]) };
    }

    const busyUnitIds = await findBusyUnitIds(tx, {
      unitIds: [toUnit.id],
      start: currentItem.startDate,
      end: currentItem.endDate,
      blockingStatuses,
      turnoverBufferMinutes,
      excludeReservationItemId: currentItem.id,
    });
    const busyReason = busyUnitIds.get(toUnit.id);
    if (busyReason === "overlap") {
      return { refusal: itemUnitErrors.unitsInvalid([toUnit.id]) };
    }
    if (busyReason === "buffer" && !input.overrideTurnoverBuffer) {
      return { refusal: itemUnitErrors.bufferConflict([toUnit.id]) };
    }

    await tx.delete(reservationItemUnits).where(eq(reservationItemUnits.id, existingAssignment.id));

    await tx.insert(reservationItemUnits).values({
      id: nanoid(),
      reservationItemId: currentItem.id,
      productUnitId: toUnit.id,
      identifierSnapshot: toUnit.identifier,
      assignedAt: new Date(),
    });

    await tx.insert(productUnitEvents).values([
      buildUnitEvent({
        productUnitId: fromUnit.id,
        event: {
          storeId,
          type: "unassigned",
          actorUserId,
          identifierSnapshot: fromUnit.identifier,
          payload: eventPayload,
        },
      }),
      buildUnitEvent({
        productUnitId: toUnit.id,
        event: {
          storeId,
          type: "assigned",
          actorUserId,
          identifierSnapshot: toUnit.identifier,
          payload: eventPayload,
        },
      }),
    ]);
    // Another unit than the one prepared: the team checks it again.
    await clearReservationPreparation(tx, {
      storeId,
      reservationIds: [currentItem.reservationId],
      reason: "units_changed",
      userId: actorUserId,
    });

    return {
      refusal: null,
      identifiers: { from: fromUnit.identifier, to: toUnit.identifier },
    };
  };

  const outcome = await runReservationTransaction(reassignUnit, {
    reservationId: item.reservationId,
  });
  // Thrown once its transaction is over: a refusal wrote nothing.
  if (outcome.refusal) throw outcome.refusal;

  await db.insert(reservationActivity).values({
    id: nanoid(),
    reservationId: item.reservationId,
    userId: actorUserId,
    activityType: "modified",
    metadata: {
      action: "unit_reassigned",
      reservationItemId: item.id,
      unitIdentifiers: outcome.identifiers,
    },
  });
  return { reservationId: item.reservationId, productId: item.productId };
}

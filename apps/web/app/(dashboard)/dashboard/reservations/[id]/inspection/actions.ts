"use server";

import { revalidatePath } from "next/cache";

import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { FilesError } from "files-sdk";

import { db, isTestReservation, shareStoreRow, type Transaction } from "@louez/db";
import {
  inspectionItems,
  inspectionPhotos,
  inspections,
  productUnits,
  products,
  reservationActivity,
  reservationItemUnits,
  reservationItems,
  reservations,
} from "@louez/db";
import {
  type CompleteInspectionInput,
  type CreateInspectionInput,
  type SignInspectionInput,
  completeInspectionSchema,
  createInspectionSchema,
  signInspectionSchema,
} from "@louez/validations";

import { log } from "@/lib/evlog";
import { getCurrentStore } from "@/lib/store-context";
import { getImageFiles } from "@/lib/storage/files";
import { deleteImageUnlessReferenced, type ImageFolder } from "@/lib/uploads/image-references";
import { captureReservationActionSucceeded } from "@/lib/product-analytics/analytics";
import { reservationAnalyticsActions } from "@/lib/product-analytics/analytics-events";
import { captureTestInspection } from "@/lib/test-reservations/lifecycle";

export interface RepairDowntimeSuggestion {
  units: Array<{
    id: string;
    identifier: string;
    productName: string;
    productId: string;
  }>;
}

/**
 * Locks the reservation's row in the write's transaction, before any of its
 * rows (the lock order: reservations, then their rows). False when it is gone:
 * a test reservation's purge (packages/api services/test-reservations.ts)
 * may delete it between the checks above and this write, which then writes
 * nothing rather than leave rows of a reservation that no longer exists.
 */
async function lockStoreReservation(
  tx: Transaction,
  storeId: string,
  reservationId: string,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: reservations.id })
    .from(reservations)
    .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)))
    .for("update");
  return row !== undefined;
}

// ============================================================================
// Create Inspection
// ============================================================================

export async function createInspection(data: CreateInspectionInput): Promise<{
  inspectionId?: string;
  error?: string;
}> {
  const store = await getCurrentStore();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  const validated = createInspectionSchema.safeParse(data);
  if (!validated.success) {
    return { error: "errors.invalidData" };
  }

  const { reservationId, type, templateId, notes, items } = validated.data;

  // Verify reservation belongs to store
  const [reservation] = await db
    .select({ id: reservations.id, customerId: reservations.customerId })
    .from(reservations)
    .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)))
    .limit(1);

  if (!reservation) {
    return { error: "errors.reservationNotFound" };
  }

  // Check if inspection already exists
  const [existing] = await db
    .select({ id: inspections.id })
    .from(inspections)
    .where(and(eq(inspections.reservationId, reservationId), eq(inspections.type, type)))
    .limit(1);

  if (existing) {
    return { error: "errors.inspectionAlreadyExists" };
  }

  const inspectionId = nanoid();
  const now = new Date();
  const inspectionItemRows: Array<typeof inspectionItems.$inferInsert> = [];
  const inspectionPhotoRows: Array<typeof inspectionPhotos.$inferInsert> = [];

  // Validate and prepare inspection items before writing the inspection.
  for (const item of items) {
    const itemId = nanoid();

    // Fetch product info for snapshot
    const [reservationItemData] = await db
      .select({
        productName: products.name,
      })
      .from(reservationItems)
      .innerJoin(products, eq(products.id, reservationItems.productId))
      .where(
        and(
          eq(reservationItems.id, item.reservationItemId),
          eq(reservationItems.reservationId, reservationId),
        ),
      )
      .limit(1);

    if (!reservationItemData) {
      return { error: "errors.invalidData" };
    }

    let unitIdentifier: string | null = null;

    if (item.productUnitId) {
      const [assignedUnit] = await db
        .select({
          identifier: productUnits.identifier,
        })
        .from(reservationItemUnits)
        .innerJoin(productUnits, eq(productUnits.id, reservationItemUnits.productUnitId))
        .where(
          and(
            eq(reservationItemUnits.reservationItemId, item.reservationItemId),
            eq(reservationItemUnits.productUnitId, item.productUnitId),
          ),
        )
        .limit(1);

      if (!assignedUnit) {
        return { error: "errors.invalidData" };
      }

      unitIdentifier = assignedUnit.identifier;
    }

    inspectionItemRows.push({
      id: itemId,
      inspectionId,
      reservationItemId: item.reservationItemId,
      productUnitId: item.productUnitId || null,
      productSnapshot: {
        name: reservationItemData.productName,
        ...(unitIdentifier ? { unitIdentifier } : {}),
      },
      overallCondition: item.overallCondition,
      notes: item.notes || null,
      createdAt: now,
    });
    for (const [displayOrder, photo] of item.photos.entries()) {
      // A bare file name (inspectionPhotoSchema) can only point into the
      // store's own folder. The URL comes from the key, never from the
      // browser: "/files/…" or the bucket's, whatever the storage mode.
      const photoKey = `${store.id}/inspections/${photo.key}`;
      inspectionPhotoRows.push({
        id: nanoid(),
        inspectionItemId: itemId,
        photoKey,
        photoUrl: await getImageFiles().url(photoKey),
        caption: photo.caption || null,
        displayOrder,
        createdAt: now,
      });
    }
  }

  const written = await db.transaction(async (tx) => {
    // The store's row for share first (an image delete holds it while it
    // checks the photos records use), then the reservation.
    await shareStoreRow(tx, store.id);
    if (!(await lockStoreReservation(tx, store.id, reservationId))) return false;
    await tx.insert(inspections).values({
      id: inspectionId,
      storeId: store.id,
      reservationId,
      type,
      status: "draft",
      templateId: templateId || null,
      notes: notes || null,
      performedById: store.userId,
      performedAt: now,
      hasDamage: false,
    });

    await tx.insert(inspectionItems).values(inspectionItemRows);

    if (inspectionPhotoRows.length > 0) {
      await tx.insert(inspectionPhotos).values(inspectionPhotoRows);
    }

    await tx.insert(reservationActivity).values({
      reservationId,
      activityType:
        type === "departure" ? "inspection_departure_started" : "inspection_return_started",
      userId: store.userId,
    });
    return true;
  });
  if (!written) {
    return { error: "errors.reservationNotFound" };
  }

  revalidatePath(`/dashboard/reservations/${reservationId}`);

  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId,
    action:
      type === "departure"
        ? reservationAnalyticsActions.startDepartureInspection
        : reservationAnalyticsActions.startReturnInspection,
    properties: {
      item_count: inspectionItemRows.length,
      photo_count: inspectionPhotoRows.length,
    },
  });
  await captureTestInspection({ storeId: store.id, reservationId, type, step: "created" });

  return { inspectionId };
}

// ============================================================================
// Complete Inspection
// ============================================================================

export async function completeInspection(
  inspectionId: string,
  data: CompleteInspectionInput,
): Promise<{
  success?: boolean;
  repairDowntimeSuggestion?: RepairDowntimeSuggestion;
  error?: string;
}> {
  const store = await getCurrentStore();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  const validated = completeInspectionSchema.safeParse(data);
  if (!validated.success) {
    return { error: "errors.invalidData" };
  }

  const { notes, hasDamage, damageDescription, estimatedDamageCost } = validated.data;

  // Get inspection and verify access
  const [inspection] = await db
    .select({
      id: inspections.id,
      reservationId: inspections.reservationId,
      type: inspections.type,
      status: inspections.status,
    })
    .from(inspections)
    .where(and(eq(inspections.id, inspectionId), eq(inspections.storeId, store.id)))
    .limit(1);

  if (!inspection) {
    return { error: "errors.inspectionNotFound" };
  }

  if (inspection.status !== "draft") {
    return { error: "errors.inspectionAlreadyCompleted" };
  }

  const now = new Date();

  const written = await db.transaction(async (tx) => {
    if (!(await lockStoreReservation(tx, store.id, inspection.reservationId))) return false;
    await tx
      .update(inspections)
      .set({
        status: "completed",
        notes: notes || null,
        hasDamage,
        damageDescription: damageDescription || null,
        estimatedDamageCost: estimatedDamageCost?.toString() || null,
        updatedAt: now,
      })
      .where(eq(inspections.id, inspectionId));

    await tx.insert(reservationActivity).values({
      reservationId: inspection.reservationId,
      activityType:
        inspection.type === "departure"
          ? "inspection_departure_completed"
          : "inspection_return_completed",
      userId: store.userId,
    });

    if (hasDamage) {
      await tx.insert(reservationActivity).values({
        reservationId: inspection.reservationId,
        activityType: "inspection_damage_detected",
        userId: store.userId,
        metadata: {
          inspectionId,
          description: damageDescription,
          estimatedCost: estimatedDamageCost,
        },
      });
    }
    return true;
  });
  if (!written) {
    return { error: "errors.inspectionNotFound" };
  }

  let repairDowntimeSuggestion: RepairDowntimeSuggestion | undefined;

  // A test inspection never takes a real unit out of service (lib/test-reservations).
  if (inspection.type === "return" && !(await isTestReservation(db, inspection.reservationId))) {
    const damagedUnits = await db
      .select({
        id: productUnits.id,
        identifier: productUnits.identifier,
        productName: products.name,
        productId: productUnits.productId,
      })
      .from(inspectionItems)
      .innerJoin(productUnits, eq(productUnits.id, inspectionItems.productUnitId))
      .innerJoin(products, eq(products.id, productUnits.productId))
      .where(
        and(
          eq(inspectionItems.inspectionId, inspectionId),
          eq(inspectionItems.overallCondition, "damaged"),
          eq(products.storeId, store.id),
        ),
      );

    const damagedUnitsById = new Map<string, (typeof damagedUnits)[number]>();
    for (const unit of damagedUnits) {
      if (!damagedUnitsById.has(unit.id)) {
        damagedUnitsById.set(unit.id, unit);
      }
    }

    const uniqueDamagedUnits = Array.from(damagedUnitsById.values());

    if (uniqueDamagedUnits.length > 0) {
      repairDowntimeSuggestion = { units: uniqueDamagedUnits };
    }
  }

  revalidatePath(`/dashboard/reservations/${inspection.reservationId}`);

  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId: inspection.reservationId,
    action:
      inspection.type === "departure"
        ? reservationAnalyticsActions.completeDepartureInspection
        : reservationAnalyticsActions.completeReturnInspection,
    properties: {
      has_damage: hasDamage,
      damaged_unit_count: repairDowntimeSuggestion?.units.length ?? 0,
    },
  });
  await captureTestInspection({
    storeId: store.id,
    reservationId: inspection.reservationId,
    type: inspection.type,
    step: "completed",
  });

  return { success: true, repairDowntimeSuggestion };
}

// ============================================================================
// Sign Inspection
// ============================================================================

export async function signInspection(
  inspectionId: string,
  data: SignInspectionInput,
): Promise<{ success?: boolean; error?: string }> {
  const store = await getCurrentStore();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  const validated = signInspectionSchema.safeParse(data);
  if (!validated.success) {
    return { error: "errors.invalidData" };
  }

  const { customerSignature } = validated.data;

  // Get inspection and verify access
  const [inspection] = await db
    .select({
      id: inspections.id,
      reservationId: inspections.reservationId,
      type: inspections.type,
      status: inspections.status,
    })
    .from(inspections)
    .where(and(eq(inspections.id, inspectionId), eq(inspections.storeId, store.id)))
    .limit(1);

  if (!inspection) {
    return { error: "errors.inspectionNotFound" };
  }

  if (inspection.status === "signed") {
    return { error: "errors.inspectionAlreadySigned" };
  }

  const now = new Date();

  const written = await db.transaction(async (tx) => {
    if (!(await lockStoreReservation(tx, store.id, inspection.reservationId))) return false;
    // Update inspection with signature
    await tx
      .update(inspections)
      .set({
        status: "signed",
        customerSignature,
        signedAt: now,
        updatedAt: now,
      })
      .where(eq(inspections.id, inspectionId));

    // Log activity
    await tx.insert(reservationActivity).values({
      reservationId: inspection.reservationId,
      activityType: "inspection_signed",
      userId: store.userId,
    });
    return true;
  });
  if (!written) {
    return { error: "errors.inspectionNotFound" };
  }

  revalidatePath(`/dashboard/reservations/${inspection.reservationId}`);

  await captureReservationActionSucceeded({
    distinctId: store.userId,
    storeId: store.id,
    reservationId: inspection.reservationId,
    action:
      inspection.type === "departure"
        ? reservationAnalyticsActions.signDepartureInspection
        : reservationAnalyticsActions.signReturnInspection,
  });

  return { success: true };
}

// ============================================================================
// Get Inspection
// ============================================================================

export async function getInspection(inspectionId: string) {
  const store = await getCurrentStore();
  if (!store) {
    return null;
  }

  const [inspection] = await db
    .select()
    .from(inspections)
    .where(and(eq(inspections.id, inspectionId), eq(inspections.storeId, store.id)))
    .limit(1);

  if (!inspection) {
    return null;
  }

  // Get items
  const items = await db
    .select()
    .from(inspectionItems)
    .where(eq(inspectionItems.inspectionId, inspectionId));

  // Get photos
  const photos = await db
    .select()
    .from(inspectionPhotos)
    .where(eq(inspectionPhotos.inspectionItemId, items.length > 0 ? items[0].id : ""));

  return {
    ...inspection,
    items,
    photos,
  };
}

// ============================================================================
// Get Inspections for Reservation
// ============================================================================

export async function getReservationInspections(reservationId: string) {
  const store = await getCurrentStore();
  if (!store) {
    return [];
  }

  const result = await db
    .select()
    .from(inspections)
    .where(and(eq(inspections.reservationId, reservationId), eq(inspections.storeId, store.id)));

  return result;
}

// ============================================================================
// Delete Photo
// ============================================================================

export async function deleteInspectionPhoto(
  photoId: string,
): Promise<{ success?: boolean; error?: string }> {
  const store = await getCurrentStore();
  if (!store) {
    return { error: "errors.unauthorized" };
  }

  // Verify photo belongs to store's inspection
  const [photo] = await db
    .select({
      id: inspectionPhotos.id,
      photoKey: inspectionPhotos.photoKey,
      thumbnailKey: inspectionPhotos.thumbnailKey,
    })
    .from(inspectionPhotos)
    .innerJoin(inspectionItems, eq(inspectionItems.id, inspectionPhotos.inspectionItemId))
    .innerJoin(inspections, eq(inspections.id, inspectionItems.inspectionId))
    .where(and(eq(inspectionPhotos.id, photoId), eq(inspections.storeId, store.id)))
    .limit(1);

  if (!photo) {
    return { error: "errors.photoNotFound" };
  }

  // The row first, so no photo ever points at a deleted file; then its files,
  // unless another photo of the store still uses them. A file the storage
  // fails to delete stays behind, unused.
  await db.delete(inspectionPhotos).where(eq(inspectionPhotos.id, photoId));

  const folder: ImageFolder = { kind: "inspection", storeId: store.id };
  const keys = photo.thumbnailKey ? [photo.photoKey, photo.thumbnailKey] : [photo.photoKey];
  for (const key of keys) {
    try {
      await deleteImageUnlessReferenced(key, folder, () => getImageFiles().delete(key));
    } catch (error) {
      if (!(error instanceof FilesError && error.code === "NotFound")) {
        log.warn({
          inspectionPhoto: { event: "file_delete_failed" },
          error: { name: error instanceof Error ? error.name : "UnknownError" },
        });
      }
    }
  }

  return { success: true };
}

import {
  customers,
  inspectionItems,
  inspectionPhotos,
  inspections,
  reservations,
  stores,
  users,
} from "@louez/db";
import type { ConditionRating } from "@louez/types";
import { asc, eq, inArray } from "drizzle-orm";

import type { DocumentReader } from "./contract-content";

/**
 * Everything an inspection's report prints but its signature, in no
 * language, with every photo in the order the report shows them: read once,
 * it gives the page the customer reads, the PDF they sign and the fingerprint
 * of both (lib/signing/document-snapshot.ts). Null while the report has no
 * number yet (services/document-numbers.ts), or once the inspection is gone.
 */
export async function readInspectionContent(executor: DocumentReader, inspectionId: string) {
  const [inspection] = await executor
    .select({
      id: inspections.id,
      reservationId: inspections.reservationId,
      type: inspections.type,
      status: inspections.status,
      reportNumber: inspections.reportNumber,
      hasDamage: inspections.hasDamage,
      notes: inspections.notes,
      performedById: inspections.performedById,
      createdAt: inspections.createdAt,
    })
    .from(inspections)
    .where(eq(inspections.id, inspectionId))
    .limit(1);
  if (!inspection?.reportNumber) return null;
  const [reservation] = await executor
    .select({
      number: reservations.number,
      firstName: customers.firstName,
      lastName: customers.lastName,
      store: {
        id: stores.id,
        name: stores.name,
        logoUrl: stores.logoUrl,
        darkLogoUrl: stores.darkLogoUrl,
        theme: stores.theme,
        address: stores.address,
        phone: stores.phone,
        email: stores.email,
        settings: stores.settings,
      },
    })
    .from(reservations)
    .innerJoin(stores, eq(stores.id, reservations.storeId))
    .innerJoin(customers, eq(customers.id, reservations.customerId))
    .where(eq(reservations.id, inspection.reservationId))
    .limit(1);
  if (!reservation) return null;
  const [performer] = inspection.performedById
    ? await executor
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, inspection.performedById))
        .limit(1)
    : [];

  const items = await executor
    .select({
      id: inspectionItems.id,
      productSnapshot: inspectionItems.productSnapshot,
      overallCondition: inspectionItems.overallCondition,
      notes: inspectionItems.notes,
    })
    .from(inspectionItems)
    .where(eq(inspectionItems.inspectionId, inspectionId))
    .orderBy(asc(inspectionItems.createdAt), asc(inspectionItems.id));
  const photos =
    items.length > 0
      ? await executor
          .select({
            id: inspectionPhotos.id,
            itemId: inspectionPhotos.inspectionItemId,
            photoKey: inspectionPhotos.photoKey,
            caption: inspectionPhotos.caption,
          })
          .from(inspectionPhotos)
          .where(
            inArray(
              inspectionPhotos.inspectionItemId,
              items.map((item) => item.id),
            ),
          )
          .orderBy(
            asc(inspectionPhotos.displayOrder),
            asc(inspectionPhotos.createdAt),
            asc(inspectionPhotos.id),
          )
      : [];

  const { store } = reservation;
  return {
    number: inspection.reportNumber,
    reservationId: inspection.reservationId,
    inspection: {
      id: inspection.id,
      type: inspection.type,
      // A report is signed only with its signature: an unsigned one is at most completed.
      status: inspection.status === "draft" ? ("draft" as const) : ("completed" as const),
      reservationNumber: reservation.number,
      customerName: `${reservation.firstName} ${reservation.lastName}`.trim(),
      hasDamage: inspection.hasDamage,
      notes: inspection.notes,
      performedByName: performer?.name || null,
      createdAt: inspection.createdAt,
    },
    items: items.map((item) => {
      const { name, unitIdentifier } = item.productSnapshot;
      return {
        id: item.id,
        productName: unitIdentifier ? `${name} — ${unitIdentifier}` : name,
        condition: item.overallCondition as ConditionRating,
        notes: item.notes,
        photos: photos
          .filter((photo) => photo.itemId === item.id)
          // A photo taken again is another row, under another key: its id is its version.
          .map((photo) => ({ id: photo.id, photoKey: photo.photoKey, caption: photo.caption })),
      };
    }),
    store: {
      id: store.id,
      name: store.name,
      logoUrl: store.logoUrl,
      darkLogoUrl: store.darkLogoUrl,
      theme: store.theme ? { mode: store.theme.mode } : null,
      address: store.address,
      phone: store.phone,
      email: store.email,
      primaryColor: store.theme?.primaryColor || "#0066FF",
    },
    timezone: store.settings?.timezone || null,
  };
}

export type InspectionContent = NonNullable<Awaited<ReturnType<typeof readInspectionContent>>>;

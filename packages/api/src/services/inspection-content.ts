import { db, inspectionItems, inspectionPhotos, inspections, type Transaction } from "@louez/db";
import { asc, eq, inArray } from "drizzle-orm";

import { sha256, stableStringify } from "../platform/hash";

/**
 * What an inspection's report states, as the customer's signature covers it:
 * its type, the team's findings item by item, their photos, its notes and the
 * damage it records. Its status is left out: signing it changes it.
 */
export interface InspectionContentSource {
  type: string;
  notes: string | null;
  hasDamage: boolean;
  damageDescription: string | null;
  estimatedDamageCost: string | null;
  items: ReadonlyArray<{
    id: string;
    productSnapshot: { name: string; unitIdentifier?: string };
    overallCondition: string | null;
    notes: string | null;
    photos: ReadonlyArray<{ id: string; photoKey: string; caption: string | null }>;
  }>;
}

/** The fingerprint of an inspection's content: SHA-256 hex of its canonical JSON. */
export function inspectionContentHash(source: InspectionContentSource): string {
  return sha256(
    stableStringify({
      type: source.type,
      notes: source.notes,
      damage: {
        found: source.hasDamage,
        description: source.damageDescription,
        estimatedCost: source.estimatedDamageCost,
      },
      items: [...source.items]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((item) => ({
          id: item.id,
          name: item.productSnapshot.name,
          unit: item.productSnapshot.unitIdentifier ?? null,
          condition: item.overallCondition,
          notes: item.notes,
          photos: [...item.photos]
            .sort((a, b) => a.id.localeCompare(b.id))
            .map((photo) => ({ key: photo.photoKey, caption: photo.caption })),
        })),
    }),
  );
}

type Executor = Pick<Transaction, "select">;

/** The inspection's content as stored now, null when it is gone. */
export async function readInspectionContent(
  executor: Executor,
  inspectionId: string,
): Promise<InspectionContentSource | null> {
  const [inspection] = await executor
    .select({
      type: inspections.type,
      notes: inspections.notes,
      hasDamage: inspections.hasDamage,
      damageDescription: inspections.damageDescription,
      estimatedDamageCost: inspections.estimatedDamageCost,
    })
    .from(inspections)
    .where(eq(inspections.id, inspectionId))
    .limit(1);
  if (!inspection) return null;
  const items = await executor
    .select({
      id: inspectionItems.id,
      productSnapshot: inspectionItems.productSnapshot,
      overallCondition: inspectionItems.overallCondition,
      notes: inspectionItems.notes,
    })
    .from(inspectionItems)
    .where(eq(inspectionItems.inspectionId, inspectionId))
    .orderBy(asc(inspectionItems.id));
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
      : [];
  return {
    ...inspection,
    items: items.map((item) => ({
      ...item,
      photos: photos.filter((photo) => photo.itemId === item.id),
    })),
  };
}

/** The fingerprint of the inspection's content as stored now; null when it is gone. */
export async function readInspectionContentHash(
  inspectionId: string,
  executor: Executor = db,
): Promise<string | null> {
  const content = await readInspectionContent(executor, inspectionId);
  return content ? inspectionContentHash(content) : null;
}

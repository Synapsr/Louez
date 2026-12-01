import "server-only";

import { eq, sql } from "drizzle-orm";

import {
  categories,
  db,
  inspectionItems,
  inspectionPhotos,
  inspections,
  lockStoreRow,
  products,
  productUnits,
  reservationItems,
  reservations,
  stores,
  type Transaction,
  users,
} from "@louez/db";
import { collectProductImageUrls, getImageKeyFromUrl } from "@louez/utils";

import type { ImageUploadKind } from "./image-upload";

/**
 * Where the images of a kind are stored, and whose they are: the user's
 * folder for an avatar, the store's for every other kind.
 */
export type ImageFolder =
  | { kind: "avatar"; userId: string }
  | { kind: Exclude<ImageUploadKind, "avatar">; storeId: string };

/** The file name a storage key ends with, as `getImageKeyFromUrl` reads it from a URL. */
const fileNameOfKey = (key: string) => key.slice(key.lastIndexOf("/") + 1);

/** A reservation line's photos of its product: a JSON list of URLs, decoded as the products' own. */
const snapshotImages = sql`JSON_EXTRACT(${reservationItems.productSnapshot}, '$.images')`.mapWith(
  products.images,
);

/**
 * The file names of a store's product photos: its products' (each version
 * of their history too), its units', and the ones its reservations keep of
 * the products they booked.
 */
async function productFileNames(tx: Transaction, storeId: string) {
  const productRows = await tx
    .select({ images: products.images, imageHistory: products.imageHistory })
    .from(products)
    .where(eq(products.storeId, storeId));
  const unitRows = await tx
    .select({ images: productUnits.images })
    .from(productUnits)
    .innerJoin(products, eq(products.id, productUnits.productId))
    .where(eq(products.storeId, storeId));
  const snapshotRows = await tx
    .select({ images: snapshotImages })
    .from(reservationItems)
    .innerJoin(reservations, eq(reservations.id, reservationItems.reservationId))
    .where(eq(reservations.storeId, storeId));
  return [
    ...productRows.flatMap((row) =>
      collectProductImageUrls(row.images ?? [], row.imageHistory ?? []),
    ),
    ...unitRows.flatMap((row) => row.images ?? []),
    ...snapshotRows.flatMap((row) => row.images ?? []),
  ].map(getImageKeyFromUrl);
}

async function categoryFileNames(tx: Transaction, storeId: string) {
  const rows = await tx
    .select({ imageUrl: categories.imageUrl })
    .from(categories)
    .where(eq(categories.storeId, storeId));
  return rows.map((row) => getImageKeyFromUrl(row.imageUrl));
}

/** Logos and banner photos share the store's `logo` folder. */
async function brandingFileNames(tx: Transaction, storeId: string) {
  const [store] = await tx
    .select({
      logoUrl: stores.logoUrl,
      darkLogoUrl: stores.darkLogoUrl,
      faviconUrl: stores.faviconUrl,
      theme: stores.theme,
    })
    .from(stores)
    .where(eq(stores.id, storeId));
  if (!store) return [];
  return [
    store.logoUrl,
    store.darkLogoUrl,
    store.faviconUrl,
    ...(store.theme?.heroImages ?? []),
    store.theme?.shareImageUrl,
  ].map(getImageKeyFromUrl);
}

async function inspectionFileNames(tx: Transaction, storeId: string) {
  const rows = await tx
    .select({ photoKey: inspectionPhotos.photoKey, thumbnailKey: inspectionPhotos.thumbnailKey })
    .from(inspectionPhotos)
    .innerJoin(inspectionItems, eq(inspectionItems.id, inspectionPhotos.inspectionItemId))
    .innerJoin(inspections, eq(inspections.id, inspectionItems.inspectionId))
    .where(eq(inspections.storeId, storeId));
  return rows
    .flatMap((row) => (row.thumbnailKey ? [row.photoKey, row.thumbnailKey] : [row.photoKey]))
    .map(fileNameOfKey);
}

async function avatarFileNames(tx: Transaction, userId: string) {
  const [user] = await tx.select({ image: users.image }).from(users).where(eq(users.id, userId));
  return [getImageKeyFromUrl(user?.image)];
}

function fileNamesIn(tx: Transaction, folder: ImageFolder) {
  switch (folder.kind) {
    case "avatar":
      return avatarFileNames(tx, folder.userId);
    case "product":
      return productFileNames(tx, folder.storeId);
    case "category":
      return categoryFileNames(tx, folder.storeId);
    case "logo":
    case "hero":
      return brandingFileNames(tx, folder.storeId);
    case "inspection":
      return inspectionFileNames(tx, folder.storeId);
  }
}

/**
 * Locks for update the row every write of the folder's records locks first:
 * the store's (products, units, categories and the storefront's images lock
 * it for update; reservations and inspections for share, `shareStoreRow`),
 * or the user's for an avatar.
 */
async function lockOwner(tx: Transaction, folder: ImageFolder) {
  if (folder.kind === "avatar") {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, folder.userId)).for("update");
  } else {
    await lockStoreRow(tx, folder.storeId);
  }
}

/**
 * Deletes the image stored under `key` with `remove`, unless a record of the
 * folder's owner still uses it: one image can be on several records (a
 * duplicated product keeps the original's photos, a past reservation the
 * photo it was booked with), so dropping it from one says nothing of the
 * others. Stored URLs are compared by their decoded file name, so an
 * absolute bucket URL and a `/files/…` path, encoded or not, name the same
 * image.
 *
 * The check and the delete run in one transaction that first locks the
 * owner's row, so every read sees one state, and a write that would add a
 * use of the image waits for the delete, or is seen by the check. A failure
 * of the database stops before the delete. Returns whether it deleted.
 */
export async function deleteImageUnlessReferenced(
  key: string,
  folder: ImageFolder,
  remove: () => Promise<unknown>,
): Promise<boolean> {
  const fileName = fileNameOfKey(key);
  return db.transaction(async (tx) => {
    await lockOwner(tx, folder);
    const fileNames = await fileNamesIn(tx, folder);
    if (fileNames.includes(fileName)) return false;
    await remove();
    return true;
  });
}

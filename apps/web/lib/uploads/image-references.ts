import "server-only";

import { and, eq, or, sql, type Column } from "drizzle-orm";

import {
  categories,
  db,
  inspectionItems,
  inspectionPhotos,
  inspections,
  products,
  productUnits,
  stores,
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
const fileNameOfKey = (key: string) => key.slice(key.lastIndexOf("/") + 1) || null;

/**
 * Whether the text of `column`, a JSON document's too, contains `fileName`:
 * it only narrows the rows to read, and the caller then compares the file
 * name of each stored URL exactly.
 */
const mentions = (column: Column, fileName: string) =>
  sql`LOCATE(${fileName}, CAST(${column} AS CHAR)) > 0`;

async function productFileNames(storeId: string, fileName: string) {
  const [productRows, unitRows] = await Promise.all([
    db
      .select({ images: products.images, imageHistory: products.imageHistory })
      .from(products)
      .where(
        and(
          eq(products.storeId, storeId),
          or(mentions(products.images, fileName), mentions(products.imageHistory, fileName)),
        ),
      ),
    db
      .select({ images: productUnits.images })
      .from(productUnits)
      .innerJoin(products, eq(products.id, productUnits.productId))
      .where(and(eq(products.storeId, storeId), mentions(productUnits.images, fileName))),
  ]);
  return [
    ...productRows.flatMap((row) =>
      collectProductImageUrls(row.images ?? [], row.imageHistory ?? []),
    ),
    ...unitRows.flatMap((row) => row.images ?? []),
  ].map(getImageKeyFromUrl);
}

async function categoryFileNames(storeId: string, fileName: string) {
  const rows = await db
    .select({ imageUrl: categories.imageUrl })
    .from(categories)
    .where(and(eq(categories.storeId, storeId), mentions(categories.imageUrl, fileName)));
  return rows.map((row) => getImageKeyFromUrl(row.imageUrl));
}

/** Logos and banner photos share the store's `logo` folder. */
async function brandingFileNames(storeId: string) {
  const [store] = await db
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

async function inspectionFileNames(storeId: string, fileName: string) {
  const rows = await db
    .select({ photoKey: inspectionPhotos.photoKey, thumbnailKey: inspectionPhotos.thumbnailKey })
    .from(inspectionPhotos)
    .innerJoin(inspectionItems, eq(inspectionItems.id, inspectionPhotos.inspectionItemId))
    .innerJoin(inspections, eq(inspections.id, inspectionItems.inspectionId))
    .where(
      and(
        eq(inspections.storeId, storeId),
        or(
          mentions(inspectionPhotos.photoKey, fileName),
          mentions(inspectionPhotos.thumbnailKey, fileName),
        ),
      ),
    );
  return rows
    .flatMap((row) => (row.thumbnailKey ? [row.photoKey, row.thumbnailKey] : [row.photoKey]))
    .map(fileNameOfKey);
}

async function avatarFileNames(userId: string) {
  const [user] = await db.select({ image: users.image }).from(users).where(eq(users.id, userId));
  return [getImageKeyFromUrl(user?.image)];
}

function fileNamesIn(folder: ImageFolder, fileName: string) {
  switch (folder.kind) {
    case "avatar":
      return avatarFileNames(folder.userId);
    case "product":
      return productFileNames(folder.storeId, fileName);
    case "category":
      return categoryFileNames(folder.storeId, fileName);
    case "logo":
    case "hero":
      return brandingFileNames(folder.storeId);
    case "inspection":
      return inspectionFileNames(folder.storeId, fileName);
  }
}

/**
 * Whether a record of the folder's owner still uses the image stored under
 * `key`: one image can be on several records (a duplicated product keeps the
 * original's photos, a banner photo can be the share image), so dropping it
 * from one says nothing of the others. Stored URLs are compared by file
 * name, so an absolute bucket URL and a `/files/…` path name the same image.
 */
export async function isImageKeyReferenced(key: string, folder: ImageFolder): Promise<boolean> {
  const fileName = fileNameOfKey(key);
  if (!fileName) return false;
  const fileNames = await fileNamesIn(folder, fileName);
  return fileNames.includes(fileName);
}

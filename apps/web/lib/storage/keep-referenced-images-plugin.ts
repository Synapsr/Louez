import { handlers, type FilesPlugin } from "files-sdk";

/**
 * Keeps the images a record still uses: deleting one leaves it in the bucket
 * and answers as a delete does, so whoever drops their own use of an image
 * never fails for an image another record holds (`isReferenced` says which).
 * A bulk delete goes through it key by key.
 */
export const keepReferencedImages = (
  isReferenced: (key: string) => Promise<boolean>,
): FilesPlugin => ({
  name: "keep-referenced-images",
  wrap: handlers({
    delete: async (operation, next) =>
      (await isReferenced(operation.key)) ? undefined : next(operation),
  }),
});

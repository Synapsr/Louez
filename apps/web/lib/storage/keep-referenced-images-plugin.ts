import { handlers, type FilesPlugin } from "files-sdk";

/**
 * Keeps the images a record still uses: each delete goes through
 * `deleteUnlessReferenced`, which runs it (`remove`) only for an image no
 * record uses, and otherwise leaves it in the bucket. Either way the delete
 * answers as a delete does, so whoever drops their own use of an image never
 * fails for an image another record holds. A bulk delete goes through it key
 * by key.
 */
export const keepReferencedImages = (
  deleteUnlessReferenced: (key: string, remove: () => Promise<unknown>) => Promise<unknown>,
): FilesPlugin => ({
  name: "keep-referenced-images",
  wrap: handlers({
    delete: async (operation, next) => {
      await deleteUnlessReferenced(operation.key, () => next(operation));
    },
  }),
});

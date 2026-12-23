import { z } from "zod";

/**
 * An instant a caller sends, ISO 8601. One written without an offset stays
 * text: the handler reads it on the store's clock (`toStoreInstant`).
 */
export const storeInstant = z.union([
  z.iso.date(),
  z.iso.datetime({ local: true }),
  z.coerce.date(),
]);

/** What the fields say of it, to a caller. */
export const STORE_INSTANT_NOTE =
  "ISO 8601; without an offset, it is read in the store's time zone, a date alone from its midnight.";

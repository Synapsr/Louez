import { z } from "zod";

/**
 * An instant a caller sends: ISO 8601 text, or a date from the dashboard. A
 * text stays one: the handler reads it (`toStoreInstant`), on the store's
 * clock when it carries no offset, never on the server's.
 */
export const storeInstant = z.union([
  z.iso.date(),
  z.iso.datetime({ local: true, offset: true }),
  // With an offset, zod asks for the seconds unless told the precision: `2027-03-01T18:00-08:00`.
  z.iso.datetime({ precision: -1, offset: true }),
  z.date(),
]);

/** What the fields say of it, to a caller. */
export const STORE_INSTANT_NOTE =
  "ISO 8601; without an offset, it is read in the store's time zone, a date alone from its midnight.";

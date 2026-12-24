import { z } from "zod";

import { PRODUCT_UNIT_DOWNTIME_REASONS } from "./product-units";
import { lateFeeChargeSchema, lateFeeRequestInput } from "./late-fees";
import { resourceLinksSchema } from "./links";
import {
  capacityShortfallSchema,
  describeShortfallLine,
  reservationReturnSchema,
  type CapacityShortfall,
  type ReservationReturn,
  type ReservationUnitConflict,
} from "./reservations";
import { apiError } from "../platform/errors";

/**
 * The contract of partial returns: part of an ongoing reservation's lines
 * given back before the whole reservation is (`reservations.recordReturn`,
 * `reservations.cancelReturn`, `reservations.listReturns`). No database here.
 */

const idSchema = z.string().min(1).max(64);

/** A return action's key: one per action, so the same action sent again writes nothing twice. */
export const RETURN_ACTION_KEY = /^[A-Za-z0-9_-]{8,64}$/;

/** Most lines one return action names. */
export const RETURN_LINES_MAX = 100;

const returnLineInput = z.object({
  reservationItemId: idSchema.describe("The reservation's line, by its ID (`items[].id`)."),
  quantity: z
    .number()
    .int()
    .min(0)
    .max(100_000)
    .optional()
    .describe(
      "How many of the line's units that no tracked unit names come back (its quantity not assigned to a unit). Default 0.",
    ),
  unitIds: z
    .array(idSchema)
    .max(500)
    .optional()
    .describe(
      "The tracked units of the line that come back, by product unit ID (`items[].assignedUnits[].productUnitId`); each counts as one.",
    ),
});

export const recordReservationReturnInput = z.object({
  id: idSchema.describe("The reservation's ID."),
  lines: z
    .array(returnLineInput)
    .min(1)
    .max(RETURN_LINES_MAX)
    .describe("What comes back, line by line: each line at most once."),
  maintenanceUnitIds: z
    .array(idSchema)
    .max(500)
    .optional()
    .describe(
      "Units among those coming back that go into maintenance at once (damaged): each gets an open downtime from the return, and is not rented until the store ends it.",
    ),
  maintenanceReason: z
    .enum(PRODUCT_UNIT_DOWNTIME_REASONS)
    .optional()
    .describe(
      "The downtime's reason for `maintenanceUnitIds`: maintenance, repair (default) or other.",
    ),
  maintenanceNote: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .describe("A note on the downtime of `maintenanceUnitIds`, such as what is damaged."),
  notifyCustomer: z
    .boolean()
    .optional()
    .describe(
      "Whether the customer gets the return receipt by e-mail. Default true: it goes when the store's “partial return” e-mail is on and the customer has an address; false sends nothing.",
    ),
  lateFee: lateFeeRequestInput
    .optional()
    .describe(
      "The late fee of what comes back now, or its cancellation. Left out, the reservation's own rule computes it; a reservation due seven days ago or more is then charged nothing.",
    ),
  actionKey: z
    .string()
    .regex(RETURN_ACTION_KEY)
    .optional()
    .describe(
      "A key of 8 to 64 letters, digits, `-` or `_` for this return action. The same action sent again with it answers what the first one recorded, and sends the customer nothing more; other lines or another `lateFee` with it are refused. Default: a new key.",
    ),
});

export const cancelReservationReturnInput = z.object({
  id: idSchema.describe("The reservation's ID."),
  returnId: idSchema.describe("The return to undo, by its ID (`returns[].id`)."),
  allowOverbooking: z
    .boolean()
    .optional()
    .describe(
      "Undo it all the same when the stock it freed has been booked since: the reservation then holds it over the stock.",
    ),
  overrideTurnoverBuffer: z
    .boolean()
    .optional()
    .describe(
      "Undo it all the same when the stock fits only without the turnover buffer the store keeps between rentals.",
    ),
});

export const listReservationReturnsInput = z.object({
  id: idSchema.describe("The reservation's ID."),
});

/** What a line has given back and still has out. */
export const reservationReturnLineSchema = z.object({
  reservationItemId: z.string(),
  productId: z.string().nullable(),
  name: z.string(),
  quantity: z.number().int().describe("What the line rents."),
  returned: z.number().int().describe("What its standing returns gave back."),
  outstanding: z.number().int().describe("What is still out: quantity less returned."),
  returnable: z
    .boolean()
    .describe("Whether the line can come back in part: a returnable product's line."),
  units: z
    .array(
      z.object({
        productUnitId: z.string(),
        identifier: z.string(),
        returned: z.boolean(),
      }),
    )
    .describe("The tracked units assigned to the line, each given back or still out."),
});

const lineStateShape = {
  reservationId: z.string(),
  status: z
    .string()
    .describe("The reservation's status: returns are recorded while it is ongoing."),
  endDate: z.date().describe("When what is still out is due back."),
  lines: z.array(reservationReturnLineSchema),
  returns: z
    .array(reservationReturnSchema)
    .describe("Every return of the reservation, the undone ones included, oldest first."),
  links: resourceLinksSchema,
};

export const listReservationReturnsOutput = z.object(lineStateShape);

/** Why the customer gets the return receipt or not. */
export const RETURN_EMAIL_STATUSES = [
  "queued",
  "not_requested",
  "turned_off",
  "no_email",
  "email_not_configured",
] as const;
export type ReturnEmailStatus = (typeof RETURN_EMAIL_STATUSES)[number];

export const recordReservationReturnOutput = z.object({
  ...lineStateShape,
  actionKey: z.string(),
  replayed: z
    .boolean()
    .describe(
      "True when this action key had already recorded these returns: nothing new was written or sent.",
    ),
  returnedAt: z.date(),
  recorded: z.array(reservationReturnSchema).describe("The returns this action recorded."),
  maintenanceConflicts: z
    .array(
      z.object({
        unitId: z.string(),
        identifier: z.string(),
        reservationId: z.string(),
        reservationNumber: z.string(),
        startDate: z.date(),
        endDate: z.date(),
      }),
    )
    .describe(
      "Other bookings that hold a unit put into maintenance here, from now on: they keep it until the store gives them another unit.",
    ),
  // Replayed operations recorded before late fees lack this field.
  lateFee: lateFeeChargeSchema
    .nullish()
    .describe(
      "What this return charged for being late; null for a reservation without a late fee rule.",
    ),
  customerEmail: z.object({
    status: z
      .enum(RETURN_EMAIL_STATUSES)
      .describe(
        "`queued`: the receipt goes out; `not_requested`: notifyCustomer was false; `turned_off`: the store turned the e-mail off; `no_email`: the customer has no address; `email_not_configured`: this instance sends no e-mail.",
      ),
    to: z
      .string()
      .nullable()
      .describe("Where it goes; null when none goes, or without read access to customers."),
  }),
});

export const cancelReservationReturnOutput = z.object({
  ...lineStateShape,
  cancelled: reservationReturnSchema,
  capacity: z.object({
    overbooked: z.boolean(),
    shortfalls: z.array(capacityShortfallSchema),
  }),
});

export type { ReservationReturn };
export type ReservationReturnLine = z.infer<typeof reservationReturnLineSchema>;

export const reservationReturnErrors = {
  notOngoing: (id: string, status: string) =>
    apiError("CONFLICT", "RESERVATION_NOT_ONGOING", {
      message: `Nothing was done: this reservation is ${status}. Part of its items comes back, or a return is undone, only while it is ongoing (picked up and not yet returned).`,
      i18nKey: "errors.partialReturn.notOngoing",
      details: { id, status },
    }),
  itemNotFound: (reservationItemId: string) =>
    apiError("NOT_FOUND", "RESERVATION_ITEM_NOT_FOUND", {
      message: `This reservation has no line ${reservationItemId}.`,
      i18nKey: "errors.partialReturn.invalid",
      details: { reservationItemId },
    }),
  notReturnable: (reservationItemId: string) =>
    apiError("CONFLICT", "RESERVATION_ITEM_NOT_RETURNABLE", {
      message: `Nothing was done: line ${reservationItemId} is not a returnable product (a consumable, an untracked or a custom item), so it never comes back in part.`,
      i18nKey: "errors.partialReturn.notReturnable",
      details: { reservationItemId },
    }),
  /**
   * The return is not one: a line named twice or bringing nothing back, a
   * unit not assigned to its line or already back, or a unit put into
   * maintenance that does not come back with this action.
   */
  invalid: (
    reason:
      | "line_repeated"
      | "nothing_returned"
      | "unit_not_assigned"
      | "unit_repeated"
      | "unit_already_returned"
      | "maintenance_unit_not_returned"
      | "maintenance_on_test_reservation",
    details: Record<string, unknown>,
  ) =>
    apiError("BAD_REQUEST", "RESERVATION_RETURN_INVALID", {
      message: `Nothing was done: ${RETURN_INVALID_SAID[reason]}.`,
      i18nKey: "errors.partialReturn.invalid",
      details: { reason, ...details },
    }),
  /** More would come back than the line has out. */
  exceedsOutstanding: (details: {
    reservationItemId: string;
    requested: number;
    returnable: number;
  }) =>
    apiError("CONFLICT", "RESERVATION_RETURN_EXCEEDS_RENTED", {
      message: `Nothing was done: line ${details.reservationItemId} has ${details.returnable} unit(s) out that no tracked unit names, and ${details.requested} would come back. Tracked units come back by unitIds.`,
      i18nKey: "errors.partialReturn.exceedsRented",
      details,
    }),
  actionReused: (actionKey: string) =>
    apiError("CONFLICT", "RESERVATION_RETURN_ACTION_REUSED", {
      message:
        "Nothing was done: this actionKey already recorded a return on this reservation, with other lines or another lateFee. Send that same request again to read what it recorded, or use a new key for a new return.",
      i18nKey: "errors.partialReturn.actionReused",
      details: { actionKey },
    }),
  notFound: (returnId: string) =>
    apiError("NOT_FOUND", "RESERVATION_RETURN_NOT_FOUND", {
      message: `This reservation has no return ${returnId}.`,
      i18nKey: "errors.partialReturn.notFound",
      details: { returnId },
    }),
  /** A unit the undone return gives back cannot serve the reservation again (S4): no flag passes it. */
  unitsUnavailable: (conflicts: ReservationUnitConflict[]) =>
    apiError("CONFLICT", "RESERVATION_UNITS_UNAVAILABLE", {
      message: `Not undone: units of this return cannot serve the reservation again until its end (${conflicts.map((conflict) => conflict.identifier).join(", ")}): another booking holds them, they are in maintenance or retired, or the stock needs them for other bookings. No flag passes it: free them first (end the maintenance, or give the other booking another unit).`,
      i18nKey: "errors.partialReturn.unitsUnavailable",
      details: { conflicts },
    }),
  /** The stock the return freed was booked since: `allowOverbooking: true` undoes it all the same. */
  insufficientCapacity: (shortfalls: CapacityShortfall[]) =>
    apiError("CONFLICT", "RESERVATION_INSUFFICIENT_CAPACITY", {
      message: `Not undone: the stock this return freed has been booked since, and cannot cover its line again until the reservation's end (${describeShortfalls(shortfalls)}). To undo it all the same, holding it over the stock, call again with allowOverbooking: true; the reservation's history records it.`,
      i18nKey: "errors.partialReturn.insufficientCapacity",
      details: { shortfalls },
    }),
  /** The line fits the stock again only without the turnover buffer: `overrideTurnoverBuffer: true`. */
  turnoverBufferShortfall: (shortfalls: CapacityShortfall[]) =>
    apiError("CONFLICT", "RESERVATION_TURNOVER_BUFFER_CONFLICT", {
      message: `Not undone: this return's line fits the stock again, but not the turnover buffer the store keeps between rentals (${describeShortfalls(shortfalls)}). To undo it all the same, with less time between rentals, call again with overrideTurnoverBuffer: true; the reservation's history records it. allowOverbooking does not pass it.`,
      i18nKey: "errors.turnoverBufferShortfall",
      details: { shortfalls },
    }),
  alreadyCancelled: (returnId: string) =>
    apiError("CONFLICT", "RESERVATION_RETURN_ALREADY_CANCELLED", {
      message: `Nothing was done: return ${returnId} was already undone.`,
      i18nKey: "errors.partialReturn.alreadyCancelled",
      details: { returnId },
    }),
} as const;

/** Each shortfall in a few words, for an error's message. */
const describeShortfalls = (shortfalls: CapacityShortfall[]) =>
  shortfalls
    .map(
      (shortfall) =>
        `${describeShortfallLine(shortfall)}: ${shortfall.requested} asked, ${shortfall.available} free`,
    )
    .join("; ");

const RETURN_INVALID_SAID = {
  line_repeated: "a line is named more than once; name each line once, with all it gives back",
  nothing_returned: "a line gives nothing back; give it a quantity or unitIds",
  unit_not_assigned: "a unit is not assigned to its line",
  unit_repeated: "a unit is named more than once",
  unit_already_returned: "a unit already came back, in a return that stands",
  maintenance_unit_not_returned: "a unit put into maintenance does not come back with this action",
  maintenance_on_test_reservation:
    "a test reservation's return puts no unit into maintenance: it holds no stock, and the unit is a real one",
} as const;

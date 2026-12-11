import { CUSTOMER_FIELD_FORMATS, CUSTOMER_FIELD_TYPES } from "@louez/types";
import { z } from "zod";

import { resourceLinksSchema } from "./links";
import { getReservationInput, reservationStatusSchema } from "./reservations";

/**
 * The preparation sheet of a reservation: what the team takes out of the
 * stock to hand it over, read from what the reservation already holds. No
 * database here.
 *
 * A caller that may not read customers gets it without the customer: their
 * name and contact, their custom fields, the delivery and return addresses,
 * what was recorded for each rented unit and the notes are null or empty, as
 * `reservations.get` leaves them out. A custom field the store flags
 * sensitive (an identity document's number) is never on the sheet: preparing
 * the goods never needs it, and the sheet is printed.
 */

export const getPreparationSheetInput = getReservationInput;

const fieldValueSchema = z.object({
  id: z.string().describe("The custom field's ID."),
  label: z.string(),
  type: z.enum(CUSTOMER_FIELD_TYPES),
  format: z
    .enum(CUSTOMER_FIELD_FORMATS)
    .nullable()
    .describe("The identifier format of a text field, which says how to write the value."),
  unit: z.string().nullable().describe("What a number is counted in, such as cm or kg."),
  value: z
    .string()
    .nullable()
    .describe(
      'As stored: a checkbox is "true" or "false", a date yyyy-MM-dd. Null for a field the checkout asks as required and that is still empty.',
    ),
});
export type PreparationFieldValue = z.infer<typeof fieldValueSchema>;

const handoverLegSchema = z.object({
  method: z
    .enum(["store", "address"])
    .describe("`store`: at the store or one of its pickup points; `address`: at the customer's."),
  location: z
    .object({
      name: z.string(),
      address: z.string().nullable(),
      city: z.string().nullable(),
      postalCode: z.string().nullable(),
      country: z.string().nullable(),
    })
    .nullable()
    .describe("The store location chosen at booking; null at the store's own address."),
  address: z
    .object({
      address: z.string().nullable(),
      city: z.string().nullable(),
      postalCode: z.string().nullable(),
      country: z.string().nullable(),
    })
    .nullable()
    .describe("Where the goods are delivered or collected; null at the store."),
});
export type PreparationHandoverLeg = z.infer<typeof handoverLegSchema>;

const preparationLineSchema = z.object({
  id: z.string().describe("The reservation line's ID."),
  productId: z.string().nullable().describe("Null for a line typed by hand."),
  name: z.string().describe("The product's name when it was booked."),
  isCustomItem: z.boolean().describe("A line typed by hand, outside the catalog."),
  options: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        value: z.string().nullable().describe("Null for an option left open: the store picks it."),
      }),
    )
    .describe("The options booked (size, colour…), in the product's order."),
  quantity: z.number().int(),
  units: z
    .object({
      assigned: z
        .array(
          z.object({
            id: z.string().describe("The assignment's ID."),
            productUnitId: z.string().describe("The unit's ID."),
            identifier: z.string().describe("Its serial number or label when it was assigned."),
          }),
        )
        .describe("The units assigned to the line that are still in the stock, oldest first."),
      deleted: z
        .array(
          z.object({
            id: z.string().describe("The assignment's ID."),
            identifier: z
              .string()
              .describe("The unit's serial number or label when it was assigned."),
          }),
        )
        .describe(
          "Units assigned to the line and deleted from the stock since: they do not count as assigned.",
        ),
      missing: z
        .number()
        .int()
        .describe(
          "How many units are still to assign: the quantity less the assigned units still in the stock.",
        ),
    })
    .nullable()
    .describe("The units of a product tracked unit by unit; null for any other line."),
  accessories: z
    .array(
      z.object({
        productId: z.string(),
        name: z.string(),
        required: z.boolean().describe("The product cannot be booked without it."),
        quantityPerUnit: z.number().int().describe("How many go with each unit of the product."),
        booked: z
          .number()
          .int()
          .describe("How many the reservation books of it, on all its lines."),
      }),
    )
    .describe(
      "The accessories the product's page links to it now, by its order: every required one, and an optional one the reservation books.",
    ),
  details: z
    .array(
      z.object({
        unitIndex: z.number().int().describe("0 for the line's first unit."),
        participantName: z.string().nullable().describe("Who the unit is for, when recorded."),
        fields: z.array(fieldValueSchema),
        incomplete: z.boolean().describe("A field the checkout asks as required is still empty."),
      }),
    )
    .describe(
      "What was recorded for each rented unit, in unit order (the store's rental detail fields); empty when the line has none.",
    ),
});
export type PreparationLine = z.infer<typeof preparationLineSchema>;

export const preparationSheetSchema = z.object({
  reservation: z.object({
    id: z.string(),
    number: z.string(),
    status: reservationStatusSchema,
    startDate: z.date().describe("When the goods go out."),
    endDate: z.date().describe("When they come back."),
  }),
  store: z.object({
    name: z.string(),
    timezone: z.string().describe("The store's time zone (IANA), in which to read the dates."),
  }),
  customer: z
    .object({
      id: z.string(),
      customerType: z.enum(["individual", "business"]),
      firstName: z.string(),
      lastName: z.string(),
      companyName: z.string().nullable(),
      email: z.string(),
      phone: z.string().nullable(),
    })
    .nullable()
    .describe("Null without read access to customers."),
  customerFields: z
    .array(fieldValueSchema)
    .describe("The customer's custom fields that hold a value, in the store's order."),
  outbound: handoverLegSchema.describe("How the goods go out."),
  return: handoverLegSchema.describe("How they come back."),
  lines: z.array(preparationLineSchema).describe("The reservation's lines, in booking order."),
  missingAccessories: z
    .array(
      z.object({
        accessoryId: z.string(),
        accessoryName: z.string(),
        products: z
          .array(z.object({ productId: z.string(), productName: z.string() }))
          .describe("Every product of the reservation that requires it, in booking order."),
        required: z.number().int().describe("How many those products require together."),
        booked: z.number().int(),
      }),
    )
    .describe(
      "The required accessories the reservation books fewer of than its products need, one entry per accessory.",
    ),
  notes: z.object({
    internal: z.string().nullable().describe("The team's notes, never shown to the customer."),
    customer: z.string().nullable().describe("What the customer wrote when booking."),
  }),
});
export type PreparationSheet = z.infer<typeof preparationSheetSchema>;

const linksShape = { links: resourceLinksSchema };

export const preparationSheetOutput = preparationSheetSchema.extend({
  reservation: preparationSheetSchema.shape.reservation.extend(linksShape),
  customer: preparationSheetSchema.shape.customer.unwrap().extend(linksShape).nullable(),
  links: resourceLinksSchema.describe(
    "`dashboard` is the printable preparation sheet in the Louez dashboard: the URL to give the user.",
  ),
});
export type PreparationSheetOutput = z.infer<typeof preparationSheetOutput>;

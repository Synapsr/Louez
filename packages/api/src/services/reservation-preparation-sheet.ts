import {
  db,
  productAccessories,
  products,
  reservationItems,
  reservationItemUnits,
  reservations,
} from "@louez/db";
import { describeLineAttributes } from "@louez/utils";
import { and, asc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";

import type { PreparationLine, PreparationSheet } from "../contracts/reservation-preparation-sheet";
import { reservationErrors } from "../contracts/reservations";
import { getCustomerFieldValues, listCustomerFieldDefinitions } from "./customer-fields";
import { listReservationItemDetails } from "./customer-fields-online";
import { readerStore, type ReservationReader } from "./reservations";
import {
  bookedByProduct,
  handoverLeg,
  lineAccessories,
  lineUnits,
  missingAccessories,
  recordedFieldValues,
  unitDetails,
  type PreparationAccessoryLink,
} from "./util.preparation-sheet";

/**
 * The preparation sheet of a reservation (contracts/reservation-preparation-sheet.ts),
 * assembled from what the reservation, its products and the store's custom
 * fields already hold. Every query filters on the reader's store. A custom
 * field the store flags sensitive never reaches the sheet.
 */

/** Who reads the sheet, and the store it is printed for. */
export interface PreparationSheetReader extends Pick<
  ReservationReader,
  "storeId" | "customers" | "testReservations"
> {
  store: { name: string; timezone: string };
}

/** The accessories the products link to now, in the order of the product's page. */
async function accessoryLinks(
  storeId: string,
  productIds: readonly string[],
): Promise<PreparationAccessoryLink[]> {
  if (productIds.length === 0) return [];
  const accessory = alias(products, "accessory");
  return db
    .select({
      productId: productAccessories.productId,
      productName: products.name,
      accessoryId: productAccessories.accessoryId,
      accessoryName: accessory.name,
      required: productAccessories.required,
      quantity: productAccessories.quantity,
    })
    .from(productAccessories)
    .innerJoin(products, eq(productAccessories.productId, products.id))
    .innerJoin(
      accessory,
      and(eq(productAccessories.accessoryId, accessory.id), eq(accessory.storeId, storeId)),
    )
    .where(
      and(eq(products.storeId, storeId), inArray(productAccessories.productId, [...productIds])),
    )
    .orderBy(asc(productAccessories.displayOrder), asc(productAccessories.id));
}

/** The customer's custom fields that hold a value. */
async function customerFieldValues(storeId: string, customerId: string) {
  const [definitions, values] = await Promise.all([
    listCustomerFieldDefinitions(storeId, { activeOnly: true, scope: "customer" }),
    getCustomerFieldValues(storeId, customerId),
  ]);
  return recordedFieldValues(
    definitions.filter((definition) => !definition.isSensitive),
    values,
  );
}

/** What was recorded for the rented units, by reservation line. */
async function unitDetailsByLine(
  storeId: string,
  reservationId: string,
): Promise<Map<string, PreparationLine["details"]>> {
  const views = await listReservationItemDetails({ storeId, reservationId, audience: "team" });
  return new Map(
    views.map((view) => [
      view.reservationItemId,
      unitDetails(
        view.fields.filter((field) => !field.isSensitive),
        view.units,
      ),
    ]),
  );
}

/** The sheet of one reservation of the reader's store, or `RESERVATION_NOT_FOUND`. */
export async function getPreparationSheet(
  reader: PreparationSheetReader,
  id: string,
): Promise<PreparationSheet> {
  const row = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, id), readerStore(reader)),
    columns: {
      id: true,
      number: true,
      status: true,
      startDate: true,
      endDate: true,
      customerId: true,
      customerNotes: true,
      internalNotes: true,
      outboundMethod: true,
      returnMethod: true,
      deliveryAddress: true,
      deliveryCity: true,
      deliveryPostalCode: true,
      deliveryCountry: true,
      returnAddress: true,
      returnCity: true,
      returnPostalCode: true,
      returnCountry: true,
      pickupLocationSnapshot: true,
      returnLocationSnapshot: true,
    },
    with: {
      customer: {
        columns: {
          id: true,
          customerType: true,
          firstName: true,
          lastName: true,
          companyName: true,
          email: true,
          phone: true,
        },
      },
      items: {
        columns: {
          id: true,
          productId: true,
          isCustomItem: true,
          quantity: true,
          productSnapshot: true,
          combinationKey: true,
          selectedAttributes: true,
        },
        with: {
          product: { columns: { trackUnits: true, bookingAttributeAxes: true } },
          assignedUnits: {
            columns: { id: true, productUnitId: true, identifierSnapshot: true },
            orderBy: [asc(reservationItemUnits.assignedAt), asc(reservationItemUnits.id)],
          },
        },
        orderBy: [asc(reservationItems.createdAt), asc(reservationItems.id)],
      },
    },
  });
  if (!row) throw reservationErrors.notFound(id);

  const catalogLines = row.items.flatMap((item) =>
    !item.isCustomItem && item.productId
      ? [{ productId: item.productId, quantity: item.quantity }]
      : [],
  );
  const booked = bookedByProduct(catalogLines);
  const [links, details, customerFields] = await Promise.all([
    accessoryLinks(reader.storeId, [...booked.keys()]),
    reader.customers ? unitDetailsByLine(reader.storeId, row.id) : null,
    reader.customers && row.customerId ? customerFieldValues(reader.storeId, row.customerId) : [],
  ]);

  const lines = row.items.map((item): PreparationLine => {
    const tracked = Boolean(item.product?.trackUnits);
    return {
      id: item.id,
      productId: item.productId,
      name: item.productSnapshot.name,
      isCustomItem: item.isCustomItem,
      options: describeLineAttributes({
        selectedAttributes: item.selectedAttributes ?? item.productSnapshot.selectedAttributes,
        combinationKey: item.combinationKey,
        axes: item.product?.bookingAttributeAxes,
        trackUnits: tracked,
      }),
      quantity: item.quantity,
      units: lineUnits(
        tracked,
        item.quantity,
        item.assignedUnits.map((unit) => ({
          id: unit.id,
          productUnitId: unit.productUnitId,
          identifier: unit.identifierSnapshot,
        })),
      ),
      accessories:
        !item.isCustomItem && item.productId ? lineAccessories(item.productId, links, booked) : [],
      details: details?.get(item.id) ?? [],
    };
  });

  const address = (leg: "delivery" | "return") =>
    leg === "delivery"
      ? {
          address: row.deliveryAddress,
          city: row.deliveryCity,
          postalCode: row.deliveryPostalCode,
          country: row.deliveryCountry,
        }
      : {
          address: row.returnAddress,
          city: row.returnCity,
          postalCode: row.returnPostalCode,
          country: row.returnCountry,
        };

  return {
    reservation: {
      id: row.id,
      number: row.number,
      status: row.status,
      startDate: row.startDate,
      endDate: row.endDate,
    },
    store: reader.store,
    customer: reader.customers ? row.customer : null,
    customerFields,
    outbound: handoverLeg(
      row.outboundMethod,
      row.pickupLocationSnapshot,
      address("delivery"),
      reader.customers,
    ),
    return: handoverLeg(
      row.returnMethod,
      row.returnLocationSnapshot,
      address("return"),
      reader.customers,
    ),
    lines,
    missingAccessories: missingAccessories(catalogLines, links),
    notes: reader.customers
      ? { internal: row.internalNotes, customer: row.customerNotes }
      : { internal: null, customer: null },
  };
}

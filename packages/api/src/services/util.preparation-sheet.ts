import type { CustomerFieldDefinition } from "@louez/types";
import type { ReservationLeg } from "@louez/utils";

import type {
  PreparationFieldValue,
  PreparationHandoverLeg,
  PreparationLine,
  PreparationSheet,
} from "../contracts/reservation-preparation-sheet";
import { validateRequiredAccessoryLines } from "./required-accessories";

/**
 * The pure parts of a preparation sheet (services/reservation-preparation-sheet.ts):
 * what each line shows from the rows already read.
 */

export type PreparationFieldDefinition = Pick<
  CustomerFieldDefinition,
  "id" | "label" | "type" | "format" | "unit" | "collectMode"
>;

/** A link from a product to one of its accessories, as the product's page sets it now. */
export interface PreparationAccessoryLink {
  productId: string;
  productName: string;
  accessoryId: string;
  accessoryName: string;
  required: boolean;
  /** Per unit of the product; the checkout counts at least one. */
  quantity: number;
}

/** A catalog line of the reservation: its product and how many it books. */
export interface PreparationCatalogLine {
  productId: string;
  quantity: number;
}

const fieldValue = (
  field: PreparationFieldDefinition,
  value: string | null,
): PreparationFieldValue => ({
  id: field.id,
  label: field.label,
  type: field.type,
  format: field.format,
  unit: field.unit,
  value,
});

/**
 * One rented unit's recorded values, in the fields' order, and the fields the
 * checkout asks as required that are still empty (`value: null`). Other empty
 * fields are left out.
 */
export function unitFieldValues(
  fields: readonly PreparationFieldDefinition[],
  values: Readonly<Record<string, string>>,
): PreparationFieldValue[] {
  return fields.flatMap((field) => {
    const value = values[field.id]?.trim();
    if (value) return [fieldValue(field, value)];
    return field.collectMode === "required" ? [fieldValue(field, null)] : [];
  });
}

/** The fields that hold a value, in the fields' order. */
export function recordedFieldValues(
  fields: readonly PreparationFieldDefinition[],
  values: Readonly<Record<string, string>>,
): PreparationFieldValue[] {
  return fields.flatMap((field) => {
    const value = values[field.id]?.trim();
    return value ? [fieldValue(field, value)] : [];
  });
}

/**
 * What was recorded for a line's units, as the sheet lists them: a unit with
 * neither a name nor a value to show is left out.
 */
export function unitDetails(
  fields: readonly PreparationFieldDefinition[],
  units: readonly {
    unitIndex: number;
    participantName: string | null;
    values: Readonly<Record<string, string>>;
  }[],
): PreparationLine["details"] {
  return units.flatMap((unit) => {
    const entries = unitFieldValues(fields, unit.values);
    if (entries.length === 0 && !unit.participantName) return [];
    return [
      {
        unitIndex: unit.unitIndex,
        participantName: unit.participantName,
        fields: entries,
        incomplete: entries.some((entry) => entry.value === null),
      },
    ];
  });
}

/**
 * A leg of the handover, as `resolveReservationLegs` (`@louez/utils`) reads it
 * from the reservation: at the store, at one of its locations, or at the
 * customer's address, which a reader without customers read does not see.
 */
export function handoverLeg(leg: ReservationLeg, customers: boolean): PreparationHandoverLeg {
  if (leg.kind === "address") {
    const known = Object.values(leg.address).some((part) => Boolean(part?.trim()));
    return { method: "address", location: null, address: customers && known ? leg.address : null };
  }
  return {
    method: "store",
    location: leg.location && {
      name: leg.location.name,
      address: leg.location.address,
      city: leg.location.city,
      postalCode: leg.location.postalCode,
      country: leg.location.country,
    },
    address: null,
  };
}

/** A unit assignment of a line, as stored: its unit is null once deleted from the stock. */
export interface PreparationAssignment {
  id: string;
  productUnitId: string | null;
  identifier: string;
}

/**
 * The units of a line: those assigned that still exist, those assigned and
 * deleted from the stock since (never counted as assigned), and how many are
 * still to assign when its product is tracked unit by unit. Null for a line
 * that has none to track.
 */
export function lineUnits(
  tracked: boolean,
  quantity: number,
  assignments: readonly PreparationAssignment[],
): PreparationLine["units"] {
  if (!tracked && assignments.length === 0) return null;
  const assigned = assignments.flatMap(({ id, productUnitId, identifier }) =>
    productUnitId ? [{ id, productUnitId, identifier }] : [],
  );
  const deleted = assignments.flatMap(({ id, productUnitId, identifier }) =>
    productUnitId ? [] : [{ id, identifier }],
  );
  return {
    assigned,
    deleted,
    missing: tracked ? Math.max(0, quantity - assigned.length) : 0,
  };
}

/** How many of each product the catalog lines book, all lines together. */
export function bookedByProduct(lines: readonly PreparationCatalogLine[]): Map<string, number> {
  const booked = new Map<string, number>();
  for (const line of lines) {
    booked.set(line.productId, (booked.get(line.productId) ?? 0) + line.quantity);
  }
  return booked;
}

/** What goes with a line's product: every required accessory, and an optional one booked. */
export function lineAccessories(
  productId: string,
  links: readonly PreparationAccessoryLink[],
  booked: ReadonlyMap<string, number>,
): PreparationLine["accessories"] {
  return links.flatMap((link) => {
    const count = booked.get(link.accessoryId) ?? 0;
    if (link.productId !== productId || (!link.required && count === 0)) return [];
    return [
      {
        productId: link.accessoryId,
        name: link.accessoryName,
        required: link.required,
        quantityPerUnit: Math.max(1, link.quantity),
        booked: count,
      },
    ];
  });
}

/**
 * The required accessories the lines book fewer of than their products
 * need, counted as the checkout counts them (`validateRequiredAccessoryLines`):
 * one entry per accessory, its need added up over every product of the lines
 * that requires it, each of them named in the order the lines book them.
 */
export function missingAccessories(
  lines: readonly PreparationCatalogLine[],
  links: readonly PreparationAccessoryLink[],
): PreparationSheet["missingAccessories"] {
  const required = links.filter((link) => link.required);
  const check = validateRequiredAccessoryLines({
    lines: [...lines],
    requiredAccessories: required.map((link) => ({
      parentProductId: link.productId,
      accessoryProductId: link.accessoryId,
      quantity: link.quantity,
    })),
  });
  const booked = bookedByProduct(lines);
  const bookingOrder = [...booked.keys()];
  return check.missing.map((entry) => {
    const requiring = required.filter(
      (link) => link.accessoryId === entry.accessoryProductId && booked.has(link.productId),
    );
    return {
      accessoryId: entry.accessoryProductId,
      accessoryName: requiring[0]?.accessoryName ?? entry.accessoryProductId,
      products: bookingOrder.flatMap((productId) => {
        const link = requiring.find((candidate) => candidate.productId === productId);
        return link ? [{ productId, productName: link.productName }] : [];
      }),
      required: entry.requiredQuantity,
      booked: entry.providedQuantity,
    };
  });
}

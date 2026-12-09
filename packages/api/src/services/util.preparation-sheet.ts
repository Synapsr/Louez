import type { CustomerFieldDefinition, ReservationLocationSnapshot } from "@louez/types";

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
 * A leg of the handover: at the store, at one of its locations, or at an
 * address, which a reader without customers read does not see.
 */
export function handoverLeg(
  method: string,
  location: ReservationLocationSnapshot | null,
  address: NonNullable<PreparationHandoverLeg["address"]>,
  customers: boolean,
): PreparationHandoverLeg {
  if (method === "address") {
    return { method: "address", location: null, address: customers ? address : null };
  }
  return {
    method: "store",
    location: location && {
      name: location.name,
      address: location.address,
      city: location.city,
      postalCode: location.postalCode,
      country: location.country,
    },
    address: null,
  };
}

/**
 * The units of a line: those assigned, and how many are still to assign
 * when its product is tracked unit by unit. Null for a line that has none to
 * track.
 */
export function lineUnits(
  tracked: boolean,
  quantity: number,
  assigned: NonNullable<PreparationLine["units"]>["assigned"],
): PreparationLine["units"] {
  if (!tracked && assigned.length === 0) return null;
  return { assigned, missing: tracked ? Math.max(0, quantity - assigned.length) : 0 };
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
 * need, counted as the checkout counts them (`validateRequiredAccessoryLines`).
 */
export function missingAccessories(
  lines: readonly PreparationCatalogLine[],
  links: readonly PreparationAccessoryLink[],
): PreparationSheet["missingAccessories"] {
  const names = new Map(
    links.flatMap((link) => [
      [link.productId, link.productName] as const,
      [link.accessoryId, link.accessoryName] as const,
    ]),
  );
  const check = validateRequiredAccessoryLines({
    lines: [...lines],
    requiredAccessories: links
      .filter((link) => link.required)
      .map((link) => ({
        parentProductId: link.productId,
        accessoryProductId: link.accessoryId,
        quantity: link.quantity,
      })),
  });
  return check.missing.map((entry) => ({
    productId: entry.parentProductId,
    productName: names.get(entry.parentProductId) ?? entry.parentProductId,
    accessoryId: entry.accessoryProductId,
    accessoryName: names.get(entry.accessoryProductId) ?? entry.accessoryProductId,
    required: entry.requiredQuantity,
    booked: entry.providedQuantity,
  }));
}

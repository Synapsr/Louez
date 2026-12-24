import {
  customerFieldDefinitions,
  customerFieldValues,
  customers,
  db,
  reservationItemDetails,
  reservationItems,
  reservations,
  type LegacySignedTerms,
  type Transaction,
} from "@louez/db";
import type { ReservationBillingSnapshot } from "@louez/types";
import { resolveReservationBilling } from "@louez/utils";
import { and, asc, eq, inArray } from "drizzle-orm";

import { sha256, stableStringify } from "../platform/hash";

/**
 * The terms of a reservation's contract, as a signature covers them: who
 * rents (the customer's name, address, billing identity and the details the
 * store asks of them), the period, the lines and their prices, what was
 * recorded of each rented unit, the amounts, the currency and how the goods
 * go out and come back. A change of any of them after a signature makes the
 * signed version stale, and a new version has to be signed.
 *
 * What the contract only reports of the rental's course is left out: the
 * payments (a payment recorded after the signature changes no term), the
 * units assigned at pickup, the customer's e-mail and phone, the notes. So
 * are the details the contract does not print: a field not shown on
 * contracts, or not asked of this kind of customer, is the team's own. The
 * language is left out too: the same terms read in another language are the
 * same contract. The signed PDF itself keeps all it printed (apps/web
 * lib/signing/document-snapshot.ts).
 */
export interface ContractTermsSource {
  number: string;
  startDate: Date;
  endDate: Date;
  pickupDayUnbilled: boolean;
  currency: string | null;
  subtotalAmount: string;
  depositAmount: string;
  totalAmount: string;
  deliveryFee: string | null;
  discountAmount: string | null;
  subtotalExclTax: string | null;
  taxAmount: string | null;
  taxRate: string | null;
  taxDisplayMode: string | null;
  tulipInsuranceAmount: string | null;
  outboundMethod: string;
  returnMethod: string;
  deliveryAddress: string | null;
  deliveryCity: string | null;
  deliveryPostalCode: string | null;
  returnAddress: string | null;
  returnCity: string | null;
  returnPostalCode: string | null;
  pickupLocationSnapshot: { name: string; address: string | null } | null;
  returnLocationSnapshot: { name: string; address: string | null } | null;
  items: ReadonlyArray<{
    id: string;
    quantity: number;
    unitPrice: string;
    totalPrice: string;
    productSnapshot: { name: string };
  }>;
  customer: {
    firstName: string;
    lastName: string;
    address: string | null;
    city: string | null;
    postalCode: string | null;
    billing: ReservationBillingSnapshot;
    /** The customer's details the contract prints, by field definition. */
    fields: Readonly<Record<string, string>>;
  };
  /** What was recorded of each rented unit the contract prints, by line. */
  itemDetails: ReadonlyArray<{
    itemId: string;
    unitIndex: number;
    participantName: string | null;
    values: unknown;
  }>;
}

const place = (snapshot: ContractTermsSource["pickupLocationSnapshot"]) =>
  snapshot ? { name: snapshot.name, address: snapshot.address } : null;

/** The fingerprint of a reservation's contract terms: SHA-256 hex of their canonical JSON. */
export function contractTermsHash(source: ContractTermsSource): string {
  return sha256(
    stableStringify({
      number: source.number,
      period: {
        start: source.startDate,
        end: source.endDate,
        pickupDayUnbilled: source.pickupDayUnbilled,
      },
      currency: source.currency,
      amounts: {
        subtotal: source.subtotalAmount,
        deposit: source.depositAmount,
        total: source.totalAmount,
        deliveryFee: source.deliveryFee,
        discount: source.discountAmount,
        subtotalExclTax: source.subtotalExclTax,
        tax: source.taxAmount,
        taxRate: source.taxRate,
        taxDisplayMode: source.taxDisplayMode,
        insurance: source.tulipInsuranceAmount,
      },
      outbound: {
        method: source.outboundMethod,
        address: source.deliveryAddress,
        city: source.deliveryCity,
        postalCode: source.deliveryPostalCode,
        location: place(source.pickupLocationSnapshot),
      },
      return: {
        method: source.returnMethod,
        address: source.returnAddress,
        city: source.returnCity,
        postalCode: source.returnPostalCode,
        location: place(source.returnLocationSnapshot),
      },
      items: [...source.items]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((item) => ({
          id: item.id,
          name: item.productSnapshot.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
        })),
      customer: source.customer,
      itemDetails: [...source.itemDetails]
        .sort((a, b) => a.itemId.localeCompare(b.itemId) || a.unitIndex - b.unitIndex)
        .map((unit) => ({
          item: unit.itemId,
          unit: unit.unitIndex,
          participant: unit.participantName,
          values: unit.values,
        })),
    }),
  );
}

/**
 * The terms as a signature recorded before terms were fingerprinted stood on
 * them, in the shape migration 0142 read them in (LegacySignedTerms): the
 * dates as stored, `YYYY-MM-DD HH:MM:SS`, the lines by id.
 */
export function legacyTermsOf(source: ContractTermsSource): LegacySignedTerms {
  const stored = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");
  return {
    start: stored(source.startDate),
    end: stored(source.endDate),
    currency: source.currency,
    amounts: {
      subtotal: source.subtotalAmount,
      deposit: source.depositAmount,
      total: source.totalAmount,
      deliveryFee: source.deliveryFee,
      discount: source.discountAmount,
      subtotalExclTax: source.subtotalExclTax,
      tax: source.taxAmount,
      taxRate: source.taxRate,
      insurance: source.tulipInsuranceAmount,
    },
    outbound: {
      method: source.outboundMethod,
      address: source.deliveryAddress,
      city: source.deliveryCity,
      postalCode: source.deliveryPostalCode,
    },
    return: {
      method: source.returnMethod,
      address: source.returnAddress,
      city: source.returnCity,
      postalCode: source.returnPostalCode,
    },
    items: source.items.map(({ id, quantity, unitPrice, totalPrice }) => ({
      id,
      quantity,
      unitPrice,
      totalPrice,
    })),
    customer: {
      firstName: source.customer.firstName,
      lastName: source.customer.lastName,
      address: source.customer.address,
      city: source.customer.city,
      postalCode: source.customer.postalCode,
    },
  };
}

const canonicalLegacyTerms = (terms: LegacySignedTerms) =>
  stableStringify({
    ...terms,
    items: [...terms.items].sort((a, b) => a.id.localeCompare(b.id)),
  });

/** Whether the terms an older signature stood on are the terms as they stand. */
export const sameLegacyTerms = (signed: LegacySignedTerms, current: LegacySignedTerms): boolean =>
  canonicalLegacyTerms(signed) === canonicalLegacyTerms(current);

type Executor = Pick<Transaction, "select">;

/** A stored detail as the contract prints it: with a value, a checkbox only ticked. */
const printedValue = (type: string, stored: string | undefined): string | null => {
  const value = stored?.trim() ?? "";
  return value === "" || (type === "checkbox" && value !== "true") ? null : value;
};

/** Of the values given, those of the fields given, as the contract prints them. */
const printedValues = (
  values: Readonly<Record<string, string>>,
  fields: ReadonlyMap<string, string>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values).flatMap(([id, stored]) => {
      const type = fields.get(id);
      const value = type === undefined ? null : printedValue(type, stored);
      return value === null ? [] : [[id, value]];
    }),
  );

/**
 * The reservation's contract terms as stored now, null when it is gone. Read
 * in a write's transaction, after the reservation's row lock, it is the state
 * the write commits on.
 */
export async function readContractTerms(
  executor: Executor,
  reservationId: string,
): Promise<ContractTermsSource | null> {
  const [reservation] = await executor
    .select({
      storeId: reservations.storeId,
      customerId: reservations.customerId,
      billingSnapshot: reservations.billingSnapshot,
      number: reservations.number,
      startDate: reservations.startDate,
      endDate: reservations.endDate,
      pickupDayUnbilled: reservations.pickupDayUnbilled,
      currency: reservations.currency,
      subtotalAmount: reservations.subtotalAmount,
      depositAmount: reservations.depositAmount,
      totalAmount: reservations.totalAmount,
      deliveryFee: reservations.deliveryFee,
      discountAmount: reservations.discountAmount,
      subtotalExclTax: reservations.subtotalExclTax,
      taxAmount: reservations.taxAmount,
      taxRate: reservations.taxRate,
      taxDisplayMode: reservations.taxDisplayMode,
      tulipInsuranceAmount: reservations.tulipInsuranceAmount,
      outboundMethod: reservations.outboundMethod,
      returnMethod: reservations.returnMethod,
      deliveryAddress: reservations.deliveryAddress,
      deliveryCity: reservations.deliveryCity,
      deliveryPostalCode: reservations.deliveryPostalCode,
      returnAddress: reservations.returnAddress,
      returnCity: reservations.returnCity,
      returnPostalCode: reservations.returnPostalCode,
      pickupLocationSnapshot: reservations.pickupLocationSnapshot,
      returnLocationSnapshot: reservations.returnLocationSnapshot,
    })
    .from(reservations)
    .where(eq(reservations.id, reservationId))
    .limit(1);
  if (!reservation) return null;
  const { storeId, customerId, billingSnapshot, ...terms } = reservation;
  const [items, [customer], fields, itemDetails] = await Promise.all([
    executor
      .select({
        id: reservationItems.id,
        quantity: reservationItems.quantity,
        unitPrice: reservationItems.unitPrice,
        totalPrice: reservationItems.totalPrice,
        productSnapshot: reservationItems.productSnapshot,
      })
      .from(reservationItems)
      .where(eq(reservationItems.reservationId, reservationId))
      .orderBy(asc(reservationItems.id)),
    executor
      .select({
        firstName: customers.firstName,
        lastName: customers.lastName,
        address: customers.address,
        city: customers.city,
        postalCode: customers.postalCode,
        customerType: customers.customerType,
        companyName: customers.companyName,
        companyNumber: customers.companyNumber,
        companyNumberScheme: customers.companyNumberScheme,
        vatNumber: customers.vatNumber,
      })
      .from(customers)
      .where(eq(customers.id, customerId))
      .limit(1),
    executor
      .select({
        definitionId: customerFieldValues.definitionId,
        value: customerFieldValues.value,
        type: customerFieldDefinitions.type,
        appliesTo: customerFieldDefinitions.appliesTo,
      })
      .from(customerFieldValues)
      .innerJoin(
        customerFieldDefinitions,
        and(
          eq(customerFieldDefinitions.id, customerFieldValues.definitionId),
          eq(customerFieldDefinitions.isActive, true),
          eq(customerFieldDefinitions.showOnContract, true),
          eq(customerFieldDefinitions.scope, "customer"),
        ),
      )
      .where(
        and(
          eq(customerFieldValues.storeId, storeId),
          eq(customerFieldValues.customerId, customerId),
        ),
      ),
    executor
      .select({
        itemId: reservationItemDetails.reservationItemId,
        unitIndex: reservationItemDetails.unitIndex,
        participantName: reservationItemDetails.participantName,
        values: reservationItemDetails.values,
      })
      .from(reservationItemDetails)
      .where(eq(reservationItemDetails.reservationId, reservationId)),
  ]);
  if (!customer) return null;
  // The fields a customer's details are printed of: shown on contracts, asked of this kind of customer.
  const customerFields = new Map(
    fields.flatMap((field) =>
      field.appliesTo === "all" || field.appliesTo === customer.customerType
        ? [[field.definitionId, field.type] as const]
        : [],
    ),
  );
  const itemFieldIds = [...new Set(itemDetails.flatMap((unit) => Object.keys(unit.values)))];
  const itemFields = new Map(
    itemFieldIds.length > 0
      ? (
          await executor
            .select({ id: customerFieldDefinitions.id, type: customerFieldDefinitions.type })
            .from(customerFieldDefinitions)
            .where(
              and(
                eq(customerFieldDefinitions.storeId, storeId),
                eq(customerFieldDefinitions.isActive, true),
                eq(customerFieldDefinitions.showOnContract, true),
                eq(customerFieldDefinitions.scope, "item"),
                inArray(customerFieldDefinitions.id, itemFieldIds),
              ),
            )
        ).map((field) => [field.id, field.type] as const)
      : [],
  );
  const quantities = new Map(items.map((item) => [item.id, item.quantity]));
  return {
    ...terms,
    items,
    customer: {
      firstName: customer.firstName,
      lastName: customer.lastName,
      address: customer.address,
      city: customer.city,
      postalCode: customer.postalCode,
      billing: resolveReservationBilling({ billingSnapshot }, customer),
      fields: printedValues(
        Object.fromEntries(fields.map((field) => [field.definitionId, field.value])),
        customerFields,
      ),
    },
    // A unit past a lowered quantity is history, not rented equipment.
    itemDetails: itemDetails.flatMap((unit) =>
      unit.unitIndex < (quantities.get(unit.itemId) ?? 0)
        ? [{ ...unit, values: printedValues(unit.values, itemFields) }]
        : [],
    ),
  };
}

/** The fingerprint of the reservation's contract terms as stored now; null when it is gone. */
export async function readContractTermsHash(
  reservationId: string,
  executor: Executor = db,
): Promise<string | null> {
  const terms = await readContractTerms(executor, reservationId);
  return terms ? contractTermsHash(terms) : null;
}

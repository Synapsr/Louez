import { reservationBilledPeriod } from "@louez/api/services/billed-period";
import {
  getCustomerFieldValues,
  listCustomerFieldDefinitions,
} from "@louez/api/services/customer-fields";
import { listReservationItemDetails } from "@louez/api/services/customer-fields-online";
import { db, documents, reservations, stores, type Transaction } from "@louez/db";
import type { CustomerFieldDefinition, CustomerFieldValues } from "@louez/types";
import { isReservationItemInsured, resolveReservationBilling } from "@louez/utils";
import { and, asc, eq, isNull } from "drizzle-orm";

import { getReservationInsuredProductIds } from "@/lib/reservations/get-insured-product-ids";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import { getCustomerPaymentRows } from "@/lib/reservations/util.payment-status";

/** A read of the database, or of a write's transaction. */
export type DocumentReader = typeof db | Transaction;

const nonEmpty = (value: string | null | undefined): string | null =>
  value && value.trim().length > 0 ? value : null;

/** What a contract prints of a custom field: never its help text, form layout or settings. */
const printedField = (definition: CustomerFieldDefinition) => ({
  id: definition.id,
  label: definition.label,
  type: definition.type,
  format: definition.format,
  unit: definition.unit,
  appliesTo: definition.appliesTo,
  showOnContract: true as const,
  isActive: true as const,
});

const onContract = (definition: CustomerFieldDefinition) =>
  definition.isActive && definition.showOnContract;

/** The values of the fields given as the contract prints them: set, a checkbox only ticked. */
const valuesOf = (
  values: CustomerFieldValues,
  fields: ReadonlyArray<Pick<CustomerFieldDefinition, "id" | "type">>,
): CustomerFieldValues =>
  Object.fromEntries(
    fields.flatMap((field) => {
      const value = values[field.id]?.trim() ?? "";
      return value === "" || (field.type === "checkbox" && value !== "true")
        ? []
        : [[field.id, value]];
    }),
  );

/**
 * Everything a contract prints but its signature, in no language: read once,
 * it gives the page the customer reads, the PDF they sign and the fingerprint
 * of both (lib/signing/document-snapshot.ts). Null while the contract has no
 * number yet (services/document-numbers.ts), or once the reservation is gone.
 */
export async function readContractContent(executor: DocumentReader, reservationId: string) {
  const reservation = await executor.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    with: {
      items: {
        orderBy: (item, { asc }) => [asc(item.createdAt), asc(item.id)],
        with: {
          assignedUnits: { orderBy: (unit, { asc }) => [asc(unit.id)] },
          // What tells whether a line is billed by calendar days.
          product: { columns: { pricingKind: true, pricingMode: true, basePeriodMinutes: true } },
        },
      },
      customer: true,
      payments: { orderBy: (payment, { asc }) => [asc(payment.createdAt), asc(payment.id)] },
    },
  });
  if (!reservation?.contractNumber) return null;
  const store = await executor.query.stores.findFirst({
    where: eq(stores.id, reservation.storeId),
  });
  if (!store) return null;
  const [working, customerFieldDefinitions, customerFieldValues, itemDetails] = await Promise.all([
    executor.query.documents.findFirst({
      where: and(
        eq(documents.reservationId, reservationId),
        eq(documents.type, "contract"),
        isNull(documents.version),
      ),
      columns: { cgvSnapshot: true },
      orderBy: asc(documents.id),
    }),
    listCustomerFieldDefinitions(store.id, { activeOnly: true, scope: "customer" }, executor),
    getCustomerFieldValues(store.id, reservation.customer.id, executor),
    listReservationItemDetails({ storeId: store.id, reservationId, audience: "team" }, executor),
  ]);
  const { customer } = reservation;
  // A final contract keeps the rental terms it was stored with (its working
  // copy's), whatever the store's setting now.
  const frozenCgv = working?.cgvSnapshot ?? null;
  // The lines its insurance contract covers, read now with the rest: what
  // the page shows, the PDF prints and the fingerprint covers.
  const insuredProductIds = await getReservationInsuredProductIds(
    {
      tulipContractId: reservation.tulipContractId,
      tulipContractStatus: reservation.tulipContractStatus,
      items: reservation.items,
    },
    executor,
  );
  // Only the custom fields the contract prints: one the team keeps for
  // itself changes nothing the customer signs.
  const customerFields = customerFieldDefinitions
    .filter(
      (definition) =>
        onContract(definition) &&
        (definition.appliesTo === "all" || definition.appliesTo === customer.customerType),
    )
    .map(printedField);

  return {
    number: reservation.contractNumber,
    reservation: {
      number: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      subtotalAmount: reservation.subtotalAmount,
      depositAmount: reservation.depositAmount,
      totalAmount: reservation.totalAmount,
      deliveryFee: reservation.deliveryFee,
      discountAmount: reservation.discountAmount,
      subtotalExclTax: reservation.subtotalExclTax,
      taxAmount: reservation.taxAmount,
      taxRate: reservation.taxRate,
      taxDisplayMode: reservation.taxDisplayMode,
      createdAt: reservation.createdAt,
      outboundMethod: reservation.outboundMethod,
      returnMethod: reservation.returnMethod,
      deliveryAddress: reservation.deliveryAddress,
      deliveryCity: reservation.deliveryCity,
      deliveryPostalCode: reservation.deliveryPostalCode,
      returnAddress: reservation.returnAddress,
      returnCity: reservation.returnCity,
      returnPostalCode: reservation.returnPostalCode,
      pickupLocationSnapshot: reservation.pickupLocationSnapshot,
      returnLocationSnapshot: reservation.returnLocationSnapshot,
    },
    customer: {
      firstName: customer.firstName,
      lastName: customer.lastName,
      email: customer.email,
      phone: customer.phone,
      address: customer.address,
      city: customer.city,
      postalCode: customer.postalCode,
      ...resolveReservationBilling(reservation, customer),
    },
    customerFields: {
      customerType: customer.customerType,
      definitions: customerFields,
      values: valuesOf(customerFieldValues, customerFields),
    },
    items: reservation.items.map((item) => ({
      id: item.id,
      insured: isReservationItemInsured(item, insuredProductIds),
      productSnapshot: {
        name: item.productSnapshot.name,
        description: item.productSnapshot.description ?? null,
      },
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
      assignedUnitIdentifiers: item.assignedUnits.flatMap((unit) =>
        unit.identifierSnapshot ? [unit.identifierSnapshot] : [],
      ),
    })),
    // Each line's details the contract prints, of the units it rents.
    itemDetails: itemDetails.flatMap((line) => {
      const fields = line.fields.filter(onContract).map(printedField);
      return fields.length > 0
        ? [
            {
              reservationItemId: line.reservationItemId,
              quantity: line.quantity,
              fields,
              units: line.units
                .filter((unit) => unit.unitIndex >= 0 && unit.unitIndex < line.quantity)
                .map((unit) => ({
                  unitIndex: unit.unitIndex,
                  participantName: unit.participantName,
                  values: valuesOf(unit.values, fields),
                })),
            },
          ]
        : [];
    }),
    // Of the deposit holds, the contract states the one on the customer's card, held
    // or captured: an attempt, a refusal, a second authorization and a released
    // hold are no payment of the contract.
    payments: getCustomerPaymentRows(reservation.payments, reservation.depositPaymentIntentId)
      .filter((payment) => !(payment.type === "deposit_hold" && payment.status === "cancelled"))
      .map((payment) => ({
        id: payment.id,
        amount: payment.amount,
        type: payment.type,
        method: payment.method as "stripe" | "cash" | "card" | "transfer" | "check" | "other",
        status: payment.status as "pending" | "completed" | "failed" | "refunded",
        paidAt: payment.paidAt,
        createdAt: payment.createdAt,
      })),
    // The days billed when the reservation does not bill its pickup day.
    billedPeriod: reservationBilledPeriod(reservation, store.settings?.timezone),
    // What a late return costs, kept since the reservation's creation. Left out
    // without a rule: the fingerprint of such a contract is the one it had.
    ...(reservation.lateFeeRule ? { lateFeeRule: reservation.lateFeeRule } : {}),
    store: {
      id: store.id,
      name: store.name,
      slug: store.slug,
      logoUrl: store.logoUrl,
      darkLogoUrl: store.darkLogoUrl,
      theme: store.theme ? { mode: store.theme.mode } : null,
      address: store.address,
      phone: store.phone,
      email: store.email,
      tvaNumber: store.settings?.tax?.taxNumber || null,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      billingAddress: store.settings?.billingAddress || null,
    },
    currency: reservationCurrency(reservation.currency, store.settings),
    timezone: store.settings?.timezone || null,
    cgvHtml:
      frozenCgv !== null
        ? nonEmpty(frozenCgv)
        : store.includeCgvInContract
          ? nonEmpty(store.cgv)
          : null,
    // A test reservation's contract binds no one (packages/db test-reservations.ts).
    isTest: reservation.isTest,
  };
}

export type ContractContent = NonNullable<Awaited<ReturnType<typeof readContractContent>>>;

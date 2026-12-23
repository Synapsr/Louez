import { db, reservationItems, reservations, type Transaction } from "@louez/db";
import { asc, eq } from "drizzle-orm";

import { sha256, stableStringify } from "../platform/hash";

/**
 * The terms of a reservation's contract, as a signature covers them: the
 * period, the lines and their prices, the amounts, the currency and how the
 * goods go out and come back. A change of any of them after a signature
 * makes the signed version stale, and a new version has to be signed.
 *
 * What the contract only reports is left out: the payments (a deposit taken
 * or a payment recorded after the signature changes no term), the units
 * assigned at pickup, the customer's contact details and the notes. The
 * language is left out too: the same terms read in another language are the
 * same contract.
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
    }),
  );
}

type Executor = Pick<Transaction, "select">;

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
  const items = await executor
    .select({
      id: reservationItems.id,
      quantity: reservationItems.quantity,
      unitPrice: reservationItems.unitPrice,
      totalPrice: reservationItems.totalPrice,
      productSnapshot: reservationItems.productSnapshot,
    })
    .from(reservationItems)
    .where(eq(reservationItems.reservationId, reservationId))
    .orderBy(asc(reservationItems.id));
  return { ...reservation, items };
}

/** The fingerprint of the reservation's contract terms as stored now; null when it is gone. */
export async function readContractTermsHash(
  reservationId: string,
  executor: Executor = db,
): Promise<string | null> {
  const terms = await readContractTerms(executor, reservationId);
  return terms ? contractTermsHash(terms) : null;
}

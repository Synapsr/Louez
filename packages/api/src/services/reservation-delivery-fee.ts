import {
  db,
  isReservationChangeBusyError,
  markReservation,
  reservationActivity,
  reservationItems,
  reservations,
  runReservationOnlyChange,
  type ReservationStatus,
  type Transaction,
} from "@louez/db";
import {
  automaticDeliveryFee,
  chargesDelivery,
  getDistanceUnit,
  getRentalOverpaid,
  getRentalPaid,
  getRentalRemaining,
  getReservationInsuranceItems,
  getReservationInsuranceSelection,
  isMarketplaceBooking,
  normalizeCurrency,
  resolveDeliveryFee,
  roundToMinorUnit,
  storeTimezone,
  type DeliveryDistances,
} from "@louez/utils";
import type { DeliverySettings } from "@louez/types";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  deliveryFeeErrors,
  type DeliveryFeeChange,
  type DeliveryFeeHistory,
} from "../contracts/reservation-delivery-fee";
import { reservationErrors } from "../contracts/reservations";
import type { Transport } from "../platform/actor";
import { raiseConfirmation, type ConfirmationRefusal } from "../platform/confirmation";
import { enqueueEffects } from "../platform/effects";
import { sha256, stableStringify } from "../platform/hash";
import type { ApiEventStore, ApiPorts } from "../platform/ports";
import { enqueueRentalSessionsExpiry } from "./rental-sessions";
import { validateReservationContract } from "./reservation-contract-validation";
import { storedLinePrice } from "./edit-line-pricing";
import { isPromoCodeDiscount } from "./pricing-facts";
import { isReservationEditable } from "./reservation-editable";
import { priceReservationEdit, type EditPricing } from "./reservation-edit-pricing";
import { freeDeliverySubtotal, reservationItemTaxValues } from "./reservation-totals";
import { fingerprintReservationEdit, reservationEditToken } from "./util.reservation-edit";

/**
 * A reservation's delivery fee set by hand, or given back to the store's
 * rates, and nothing else: from the dashboard's edit when it changes only the
 * fee, the API and agents (`reservations.updateDeliveryFee`,
 * docs/domain/reservation-changes.md).
 *
 * Every line keeps its stored price and its recorded rate, the insurance its
 * amount, the discount and the deposit theirs. The tax and the totals are
 * computed again as an edit computes them (`priceReservationEdit`), with the
 * fee `resolveDeliveryFee` gives. Nothing is charged or refunded: what
 * remains to pay, or was paid beyond the total, is reported.
 *
 * It never calls the insurer, the routing service, Stripe or an e-mail: the
 * customer's message, when asked for, is a row of the outbox written with the
 * change. The work may run three times: it holds no outside effect.
 */

/** Who changes the fee, on which store, and where the effects go. */
export interface DeliveryFeeCaller {
  storeId: string;
  /** The signed-in user, recorded on the activity row. */
  userId: string | null;
  transport: Transport;
  /** May read customers: the preview then names the customer and where the message goes. */
  customers: boolean;
  store: ApiEventStore;
  ports: Pick<ApiPorts, "afterCommit" | "dispatchEffects" | "emailConfigured">;
}

export interface DeliveryFeeRequest {
  id: string;
  /** The fee for both legs, set by hand; null goes back to the store's rates. */
  amount: number | null;
  notifyCustomer: boolean;
}

/** The reservation a dashboard form loaded, and the total it showed: another one refuses the change. */
export interface DeliveryFeeExpectation {
  editToken?: string;
  total?: number;
}

export interface DeliveryFeePreview {
  summary: string;
  reservation: {
    id: string;
    number: string;
    status: ReservationStatus;
    currency: string;
    previousDeliveryFee: string;
    previousDeliveryFeeManual: boolean;
    deliveryFee: string;
    deliveryFeeManual: boolean;
    previousTotal: string;
    total: string;
    previousTaxAmount: string | null;
    taxAmount: string | null;
    /** New total less the previous one: owed when positive. */
    difference: string;
    balanceDue: string;
    overpaid: string;
  };
  /** Null when the caller may not read customers. */
  customer: { name: string; email: string } | null;
  messages: Array<{ message: "reservation_modified"; channel: "email"; to?: string }>;
  /** Where the message goes and in which language, never shown: the confirmation binds it. */
  recipientsHash: string;
  /** The reservation as the change read it, never shown: bound. */
  fingerprint: string;
}

/** Asks the caller under the change's lock: null goes on, a refusal stops. */
export type DeliveryFeeConfirmStep = (
  preview: DeliveryFeePreview,
  tx: Transaction,
) => Promise<ConfirmationRefusal | null>;

const cents = (value: number | string | null) => Math.round(Number(value ?? 0) * 100);
const money = (value: number | string | null) => (cents(value) / 100).toFixed(2);
const nullableMoney = (value: number | null) => (value === null ? null : money(value));

/**
 * What a “modified” activity row keeps of the delivery fee: null when the
 * change left it as it was. A fee set by hand at the amount the rates gave is
 * kept too, as no calculation replaces it from then on.
 */
export const deliveryFeeHistoryOf = (
  previous: { fee: number; isManual: boolean },
  updated: { fee: number; isManual: boolean; hasAddressLeg: boolean },
): DeliveryFeeHistory | null =>
  cents(previous.fee) === cents(updated.fee) && previous.isManual === updated.isManual
    ? null
    : {
        previous: previous.fee,
        updated: updated.fee,
        backToAutomatic: previous.isManual && !updated.isManual && updated.hasAddressLeg,
      };

const readLocked = (tx: Transaction, id: string, storeId: string) =>
  tx.query.reservations.findFirst({
    where: and(eq(reservations.id, id), eq(reservations.storeId, storeId)),
    with: { store: true, customer: true, payments: true, items: true },
  });
type LockedReservation = NonNullable<Awaited<ReturnType<typeof readLocked>>>;

/** Why this reservation's fee cannot be set, read from what it stores; null when it can. */
const refusalOf = (locked: LockedReservation): Error | null => {
  const { id, status } = locked;
  if (locked.archivedAt) return deliveryFeeErrors.archived(id);
  if (!isReservationEditable(status)) return deliveryFeeErrors.closed(id, status);
  if (isMarketplaceBooking(locked)) return deliveryFeeErrors.marketplace(id);
  if (locked.outboundMethod !== "address" && locked.returnMethod !== "address") {
    return deliveryFeeErrors.notDelivered(id);
  }
  return null;
};

type StoredRoutes = Pick<
  LockedReservation,
  "outboundMethod" | "returnMethod" | "deliveryDistanceKm" | "returnDistanceKm"
>;

const distanceOf = (method: string, distanceKm: string | null) =>
  method === "address" && distanceKm !== null ? Number(distanceKm) : null;

/** The routes the reservation keeps, which the rates price when no leg moves. */
export const storedDistancesOf = (stored: StoredRoutes): DeliveryDistances => ({
  outboundKm: distanceOf(stored.outboundMethod, stored.deliveryDistanceKm),
  returnKm: distanceOf(stored.returnMethod, stored.returnDistanceKm),
});

/**
 * The leg these rates cannot price: it goes to an address, no distance was
 * kept for it, and it would be free. Rates that ask nothing for this rental
 * (`freeDeliverySubtotal`) need none.
 */
export const unpricedLegOf = (
  stored: StoredRoutes,
  settings: DeliverySettings | null | undefined,
  rentalSubtotal: number,
): "outbound" | "return" | null => {
  if (!chargesDelivery(settings, rentalSubtotal)) return null;
  const { outboundKm, returnKm } = storedDistancesOf(stored);
  if (stored.outboundMethod === "address" && outboundKm === null) return "outbound";
  if (stored.returnMethod === "address" && returnKm === null) return "return";
  return null;
};

/** The rental's own lines, and the ones that carry its insurance. */
const linesOf = (locked: LockedReservation) => {
  const insuranceItems = getReservationInsuranceItems(locked);
  return { lines: locked.items.filter((item) => !insuranceItems.includes(item)), insuranceItems };
};

/** The reservation's totals with this fee, every line and the insurance as stored. */
async function priceWithFee(
  tx: Transaction,
  locked: LockedReservation,
  lines: LockedReservation["items"],
  amount: number | null,
) {
  // Read with the reservation, once: what prices the fee is what is written.
  const { settings } = locked.store;
  const pricing = await priceReservationEdit(tx, {
    storeId: locked.storeId,
    settings,
    window: { start: locked.startDate, end: locked.endDate },
    timezone: storeTimezone(locked.pricingTimezone ?? settings?.timezone),
    pickupDayUnbilled: locked.pickupDayUnbilled,
    lines: lines.map((item) => ({
      // None is priced again: each keeps its amount, its promotion and the rate it recorded.
      ...storedLinePrice(item),
      pricedFromProductId: null,
      productId: item.productId,
      quantity: item.quantity,
      taxExempt: item.taxExempt,
    })),
    insuranceAmount: getReservationInsuranceSelection(locked).amount,
    discountAmount: Number(locked.discountAmount ?? 0),
    isPromoCodeDiscount: isPromoCodeDiscount(locked),
    totalDeposit: Number(locked.depositAmount),
    deliveryFee: (rentalSubtotal) =>
      resolveDeliveryFee({
        hasAddressLeg: true,
        manualFee: amount,
        automaticFee: () =>
          automaticDeliveryFee(storedDistancesOf(locked), settings?.delivery, rentalSubtotal),
      }).fee,
    recordedTaxDisplayMode: locked.taxDisplayMode,
    recordedTaxRate: locked.taxRate === null ? null : Number(locked.taxRate),
    currency: normalizeCurrency(locked.currency, settings?.currency),
  });
  // No line is priced from its product, so none can have changed meanwhile.
  if (!pricing.ok) throw reservationErrors.busy(locked.id);
  return pricing;
}

/** Each line's tax figures, then the reservation's fee and totals. */
async function writeFee(
  tx: Transaction,
  locked: LockedReservation,
  change: {
    pricing: Extract<EditPricing, { ok: true }>;
    lines: LockedReservation["items"];
    insuranceItems: LockedReservation["items"];
    isManual: boolean;
  },
) {
  const { pricing, lines, insuranceItems, isManual } = change;
  const writes = [
    ...lines.map((item, index) => ({
      id: item.id,
      values: reservationItemTaxValues(pricing.lines[index]!),
    })),
    ...insuranceItems.map((item) => ({
      id: item.id,
      values: reservationItemTaxValues({ ...pricing.insurance, taxExempt: true }),
    })),
  ];
  for (const { id, values } of writes) {
    await tx
      .update(reservationItems)
      .set(values)
      .where(and(eq(reservationItems.id, id), eq(reservationItems.reservationId, locked.id)));
  }
  const { totals } = pricing;
  await tx
    .update(reservations)
    .set({
      deliveryFee: money(pricing.deliveryFee),
      deliveryFeeManual: isManual,
      // The rates are the store's unit's; an amount set by hand leaves the distances as they read.
      deliveryDistanceUnit: isManual ? undefined : getDistanceUnit(locked.store.settings?.delivery),
      subtotalAmount: money(totals.subtotal),
      totalAmount: money(totals.total),
      subtotalExclTax: nullableMoney(totals.subtotalExclTax),
      taxAmount: nullableMoney(totals.taxAmount),
      taxRate: nullableMoney(totals.taxRate),
      taxDisplayMode: pricing.taxDisplayMode,
      updatedAt: new Date(),
    })
    .where(and(eq(reservations.id, locked.id), eq(reservations.storeId, locked.storeId)));
}

type Outcome<View> =
  | { kind: "refused"; error: Error }
  | { kind: "confirm"; refusal: ConfirmationRefusal }
  | {
      kind: "done";
      status: ReservationStatus;
      itemCount: number;
      view: View;
      result: DeliveryFeeChange;
      total: number;
      effectIds: string[];
    };

/**
 * Sets a reservation's delivery fee, or gives it back to the store's rates.
 * Refuses, before anything is asked or written: a reservation that is not the
 * store's, archived, over or refused, booked through the marketplace, or with
 * no leg to an address; an amount its currency cannot hold; and the rates
 * asked for a leg no distance was kept for. A fee already as asked answers
 * `changed: false` and writes nothing: one the rates gave is not worked out
 * again until something changes the reservation.
 */
export async function changeReservationDeliveryFee<View>(
  caller: DeliveryFeeCaller,
  request: DeliveryFeeRequest,
  options: {
    /**
     * What the caller answers with, read in the change's own transaction after
     * its write: this change's result, whatever commits after it.
     */
    view: (tx: Transaction) => Promise<View>;
    confirm?: DeliveryFeeConfirmStep;
    expected?: DeliveryFeeExpectation;
  },
): Promise<{ view: View; status: ReservationStatus; total: number } & DeliveryFeeChange> {
  const { storeId } = caller;
  const { id, amount } = request;

  // A plain read first: a reservation that is not the store's takes no lock.
  const [current] = await db
    .select({ id: reservations.id })
    .from(reservations)
    .where(and(eq(reservations.id, id), eq(reservations.storeId, storeId)));
  if (!current) throw reservationErrors.notFound(id);
  // A message promised that cannot go is refused before anything is asked.
  if (request.notifyCustomer && caller.ports.emailConfigured?.() === false) {
    throw reservationErrors.customerUnreachable(id, "email_not_configured");
  }

  let outcome: Outcome<View>;
  try {
    outcome = await runReservationOnlyChange({ reservationId: id, storeId }, async (tx) => {
      const locked = await readLocked(tx, id, storeId);
      if (!locked) return { kind: "refused", error: reservationErrors.notFound(id) };
      const refusal = refusalOf(locked);
      if (refusal) return { kind: "refused", error: refusal };
      const { expected } = options;
      if (
        expected?.editToken !== undefined &&
        reservationEditToken(locked, locked.items) !== expected.editToken
      ) {
        return { kind: "refused", error: deliveryFeeErrors.changedMeanwhile(id) };
      }
      const currency = normalizeCurrency(locked.currency, locked.store.settings?.currency);
      if (amount !== null && cents(roundToMinorUnit(amount, currency)) !== cents(amount)) {
        return { kind: "refused", error: deliveryFeeErrors.amountTooPrecise(currency) };
      }
      const to = locked.customer?.email;
      if (request.notifyCustomer && !to) {
        return { kind: "refused", error: reservationErrors.customerUnreachable(id, "no_email") };
      }

      const paid = getRentalPaid(locked.payments, currency);
      const balanceOf = (totalAmount: number) => ({
        balanceDue: money(getRentalRemaining({ totalAmount }, paid, currency)),
        overpaid: money(getRentalOverpaid({ totalAmount }, paid)),
      });
      const previous = {
        previousDeliveryFee: money(locked.deliveryFee),
        previousDeliveryFeeManual: locked.deliveryFeeManual,
        previousTotal: money(locked.totalAmount),
      };
      const isManual = amount !== null;
      const done = async (
        total: number,
        change: Pick<DeliveryFeeChange, "changed" | "customerMessage">,
        effectIds: string[],
      ): Promise<Outcome<View>> => ({
        kind: "done",
        status: locked.status,
        itemCount: locked.items.length,
        view: await options.view(tx),
        total,
        effectIds,
        result: {
          ...change,
          ...previous,
          difference: money(total - Number(locked.totalAmount)),
          ...balanceOf(total),
        },
      });
      const isAsStored = isManual
        ? locked.deliveryFeeManual && cents(locked.deliveryFee) === cents(amount)
        : !locked.deliveryFeeManual;
      if (isAsStored) {
        return done(Number(locked.totalAmount), { changed: false, customerMessage: null }, []);
      }

      const { lines, insuranceItems } = linesOf(locked);
      const unpriced = isManual
        ? null
        : unpricedLegOf(
            locked,
            locked.store.settings?.delivery,
            freeDeliverySubtotal(lines.map(storedLinePrice)),
          );
      if (unpriced) {
        return { kind: "refused", error: deliveryFeeErrors.distanceUnknown(id, unpriced) };
      }
      const pricing = await priceWithFee(tx, locked, lines, amount);
      const { total } = pricing.totals;
      if (expected?.total !== undefined && cents(expected.total) !== cents(total)) {
        return { kind: "refused", error: deliveryFeeErrors.changedMeanwhile(id) };
      }

      const messages: DeliveryFeePreview["messages"] = request.notifyCustomer
        ? [{ message: "reservation_modified", channel: "email" }]
        : [];
      if (options.confirm) {
        const refusal = await options.confirm(
          previewOf({
            locked,
            caller,
            currency,
            pricing,
            isManual,
            messages,
            facts: { ...previous, ...balanceOf(total) },
          }),
          tx,
        );
        // Committed: the new preview stays recorded for its token.
        if (refusal) return { kind: "confirm", refusal };
      }

      await writeFee(tx, locked, { pricing, lines, insuranceItems, isManual });
      // The fee and the totals are in the billing snapshot.
      await markReservation(tx, { id, storeId });
      await validateReservationContract(tx, id, storeId, "confirmation");
      await tx.insert(reservationActivity).values({
        id: nanoid(),
        reservationId: id,
        userId: caller.userId,
        activityType: "modified",
        metadata: {
          actor:
            caller.transport === "rpc" ? "store_user" : caller.transport === "mcp" ? "mcp" : "api",
          deliveryFee: deliveryFeeHistoryOf(
            { fee: Number(locked.deliveryFee ?? 0), isManual: locked.deliveryFeeManual },
            { fee: pricing.deliveryFee, isManual, hasAddressLeg: true },
          ),
          difference: Number(money(total - Number(locked.totalAmount))),
          currency,
          notifyCustomer: request.notifyCustomer,
        },
      });

      const period = {
        startDate: locked.startDate.toISOString(),
        endDate: locked.endDate.toISOString(),
      };
      const messageIds =
        messages.length > 0 && to
          ? await enqueueEffects(tx, storeId, [
              {
                type: "reservation.modifiedEmail",
                orderingKey: `reservation:${id}:customer:email`,
                reservationId: id,
                customerId: locked.customerId,
                payload: {
                  storeId,
                  reservationId: id,
                  to,
                  previousPeriod: period,
                  period,
                  userId: caller.userId,
                },
              },
            ])
          : [];
      // A lower total leaves the rental's open sessions charging more than remains.
      const sessionIds =
        cents(total) < cents(locked.totalAmount)
          ? await enqueueRentalSessionsExpiry(tx, storeId, id)
          : [];
      return done(
        total,
        {
          changed: true,
          customerMessage:
            messageIds.length > 0
              ? { channel: "email", to: caller.customers ? (to ?? null) : null }
              : null,
        },
        [...messageIds, ...sessionIds],
      );
    });
  } catch (error) {
    if (isReservationChangeBusyError(error)) throw reservationErrors.busy(id);
    throw error;
  }

  if (outcome.kind === "confirm") return raiseConfirmation(outcome.refusal);
  if (outcome.kind === "refused") throw outcome.error;
  const { view, result, status, total } = outcome;
  if (result.changed) {
    runAfterCommit(() => {
      if (outcome.effectIds.length > 0) caller.ports.dispatchEffects(outcome.effectIds);
    });
    runAfterCommit(() =>
      caller.ports.afterCommit({
        type: "reservation.deliveryFeeChanged",
        store: caller.store,
        reservationId: id,
        transport: caller.transport,
        status,
        itemCount: outcome.itemCount,
        notifyCustomer: request.notifyCustomer,
      }),
    );
  }
  return { view, status, total, ...result };
}

/** An effect must never fail a write that has committed: a queued row stays for the cron. */
const runAfterCommit = (effect: () => void) => {
  try {
    effect();
  } catch (error) {
    console.error("An effect of a delivery fee change failed after its commit:", error);
  }
};

const previewOf = ({
  locked,
  caller,
  currency,
  pricing,
  isManual,
  messages,
  facts,
}: {
  locked: LockedReservation;
  caller: DeliveryFeeCaller;
  currency: string;
  pricing: Extract<EditPricing, { ok: true }>;
  isManual: boolean;
  messages: DeliveryFeePreview["messages"];
  facts: Pick<
    DeliveryFeePreview["reservation"],
    | "previousDeliveryFee"
    | "previousDeliveryFeeManual"
    | "previousTotal"
    | "balanceDue"
    | "overpaid"
  >;
}): DeliveryFeePreview => {
  const total = money(pricing.totals.total);
  const deliveryFee = money(pricing.deliveryFee);
  const difference = money(pricing.totals.total - Number(locked.totalAmount));
  const name = [locked.customer?.firstName, locked.customer?.lastName].filter(Boolean).join(" ");
  const customer =
    caller.customers && locked.customer ? { name, email: locked.customer.email } : null;
  const email = locked.customer?.email;
  const summary = [
    `Change the delivery fee of reservation #${locked.number}${customer ? ` for ${customer.name}` : ""} from ${facts.previousDeliveryFee} to ${deliveryFee} ${currency}.`,
    isManual
      ? "It is then set by hand: no calculation replaces it, whatever changes in the reservation, while a leg goes to an address."
      : "It is then worked out again from the store's rates, now and at each later change of the reservation.",
    `Its total goes from ${facts.previousTotal} to ${total} ${currency} (difference ${difference} ${currency}). Nothing is charged or refunded: ${facts.balanceDue} ${currency} remain to pay${Number(facts.overpaid) > 0 ? `, and ${facts.overpaid} ${currency} were paid beyond the new total` : ""}.`,
    messages.length > 0
      ? `${customer ? `${customer.name} (${customer.email})` : "The customer"} gets the "booking modified" message by email.`
      : "No message goes to the customer.",
  ].join(" ");
  return {
    summary,
    reservation: {
      id: locked.id,
      number: locked.number,
      status: locked.status,
      currency,
      ...facts,
      deliveryFee,
      deliveryFeeManual: isManual,
      total,
      previousTaxAmount: locked.taxAmount === null ? null : money(locked.taxAmount),
      taxAmount: nullableMoney(pricing.totals.taxAmount),
      difference,
    },
    customer,
    messages:
      caller.customers && email ? messages.map((entry) => ({ ...entry, to: email })) : messages,
    recipientsHash: sha256(
      stableStringify({ locale: locked.locale, to: messages.length > 0 ? email : null }),
    ),
    fingerprint: fingerprintReservationEdit(locked, locked.items),
  };
};

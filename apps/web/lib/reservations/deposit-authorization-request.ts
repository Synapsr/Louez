import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  type Database,
  type Transaction,
  reservationActivity,
  reservations,
  verificationCodes,
} from "@louez/db";
import type { StoreSettings } from "@louez/types";
import { usesStripeConnect } from "@louez/payments/collector";

import { log } from "@/lib/evlog";
import { getStorefrontUrl } from "@/lib/storefront-url";

import { resolveSavedCardAccount } from "./deposit-hold";
import { reservationCurrency } from "./payment-billing-facts";

// The customer's own authorization of a deposit, asked by a link to the store's
// authorize-deposit page: the store sends one when it requests the deposit, and Louez
// sends one when the card saved for the deposit cannot be held any more.

/** How long a deposit authorization link stays valid. */
const LINK_VALIDITY_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A link to the store's authorize-deposit page for the reservation, valid seven days:
 * the deposit is held there on the store's connected account of today.
 */
export async function createDepositAuthorizationLink(
  database: Database | Transaction,
  input: {
    readonly storeId: string;
    readonly storeSlug: string;
    readonly reservationId: string;
    readonly customerEmail: string;
  },
): Promise<{ readonly url: string; readonly expiresAt: Date }> {
  const token = nanoid(64);
  const expiresAt = new Date(Date.now() + LINK_VALIDITY_MS);
  await database.insert(verificationCodes).values({
    id: nanoid(),
    email: input.customerEmail,
    storeId: input.storeId,
    code: "", // Not used for instant_access
    type: "instant_access",
    token,
    reservationId: input.reservationId,
    expiresAt,
    createdAt: new Date(),
  });
  const url = `${getStorefrontUrl(input.storeSlug)}/authorize-deposit/${input.reservationId}?token=${token}`;
  return { url, expiresAt };
}

/** What the request reads of the store. */
export type DepositAuthorizationStore = {
  readonly id: string;
  readonly slug: string;
  readonly settings: Pick<StoreSettings, "currency"> | null;
  readonly stripeAccountId: string | null;
  readonly stripeChargesEnabled: boolean | null;
  readonly paymentProcessor: string | null;
};

/** The message that sends the link to the customer. */
export type DepositAuthorizationMessage = {
  readonly to: string;
  readonly reservation: {
    readonly id: string;
    readonly number: string;
    readonly currency: string;
    readonly locale: string | null;
  };
  readonly customer: { readonly firstName: string; readonly lastName: string };
  readonly depositAmount: number;
  readonly authorizationUrl: string;
};

export type DepositAuthorizationRequestDeps = {
  readonly database: Database;
  /** Whether this Louez sends emails. */
  readonly emailConfigured: () => boolean;
  readonly sendEmail: (message: DepositAuthorizationMessage) => Promise<void>;
};

export type DepositAuthorizationRequest =
  | { readonly requested: false }
  | {
      readonly requested: true;
      /** The link, for the store to send itself when no email went out. */
      readonly authorizationUrl: string;
      readonly emailSent: boolean;
    };

/**
 * After the store's hold failed on a card saved on a connected account the store has
 * left: Stripe knows the card on that account only, and cannot hold it on the store's
 * account of today. The customer is asked to authorize the deposit again on the
 * store's page, which holds it on the store's account of today: a link valid seven
 * days, emailed when the customer has an email and this Louez sends emails, and an
 * activity line on the reservation. Nothing is asked while the deposit has not failed,
 * while the card lives on the store's account of today, while that account takes
 * no charges, as its page would refuse, or once the reservation is archived.
 */
export async function requestDepositAuthorizationAfterLeftAccountFailure(
  deps: DepositAuthorizationRequestDeps,
  input: {
    readonly store: DepositAuthorizationStore;
    readonly reservationId: string;
    readonly actorUserId: string | null;
  },
): Promise<DepositAuthorizationRequest> {
  const { database } = deps;
  const { store, reservationId } = input;
  if (!usesStripeConnect(store)) return { requested: false };

  const reservation = await database.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
    columns: {
      number: true,
      currency: true,
      locale: true,
      depositAmount: true,
      depositStatus: true,
      stripePaymentMethodId: true,
      isTest: true,
    },
    with: { customer: { columns: { firstName: true, lastName: true, email: true } } },
  });
  if (
    !reservation ||
    reservation.isTest ||
    reservation.depositStatus !== "failed" ||
    !reservation.stripePaymentMethodId
  ) {
    return { requested: false };
  }
  const depositAmount = Number.parseFloat(reservation.depositAmount);
  if (!(depositAmount > 0)) return { requested: false };
  const cardAccount = await resolveSavedCardAccount(database, {
    reservationId,
    stripePaymentMethodId: reservation.stripePaymentMethodId,
    fallbackStoreAccountId: store.stripeAccountId,
  });
  if (cardAccount === store.stripeAccountId) return { requested: false };

  // Under the reservation's lock, which archiving takes too: an archived reservation is
  // sent no link.
  const link = await database.transaction(async (tx) => {
    const [locked] = await tx
      .select({ archivedAt: reservations.archivedAt })
      .from(reservations)
      .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)))
      .for("update");
    if (!locked || locked.archivedAt) return null;
    return createDepositAuthorizationLink(tx, {
      storeId: store.id,
      storeSlug: store.slug,
      reservationId,
      customerEmail: reservation.customer.email,
    });
  });
  if (!link) return { requested: false };

  let emailSent = false;
  if (reservation.customer.email && deps.emailConfigured()) {
    try {
      await deps.sendEmail({
        to: reservation.customer.email,
        reservation: {
          id: reservationId,
          number: reservation.number,
          currency: reservationCurrency(reservation.currency, store.settings),
          locale: reservation.locale,
        },
        customer: {
          firstName: reservation.customer.firstName,
          lastName: reservation.customer.lastName,
        },
        depositAmount,
        authorizationUrl: link.url,
      });
      emailSent = true;
    } catch (error) {
      log.error(
        "deposit-authorization",
        `the link of reservation ${reservationId} was not emailed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  await database.insert(reservationActivity).values({
    id: nanoid(),
    reservationId,
    userId: input.actorUserId,
    activityType: "access_link_sent",
    metadata: {
      kind: "deposit_authorization",
      reason: "saved_card_on_left_account",
      method: emailSent ? "email" : null,
      expiresAt: link.expiresAt.toISOString(),
    },
  });
  return { requested: true, authorizationUrl: link.url, emailSent };
}

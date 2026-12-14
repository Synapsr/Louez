"use server";

import {
  checkExistingReservationInventory,
  ReservationInventoryError,
} from "@/lib/reservations/reserve-inventory";

import { markReservationForCalendarSync, validateReservationContract } from "@louez/api/services";

import { revalidatePath } from "next/cache";

import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";

import {
  ConsumableStockError,
  consumeReservationStock,
  db,
  payments,
  reservationActivity,
  reservations,
  stores,
  verificationCodes,
} from "@louez/db";

import { dispatchCustomerNotification } from "@/lib/notifications/customer-dispatcher";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import {
  recordMarketplaceFee,
  recordReservationFee,
  voidReservationFee,
} from "@/lib/pay-as-you-go";
import {
  captureProductServerEvent,
  toAnalyticsAmountCents,
} from "@/lib/product-analytics/analytics";
import { productAnalyticsEvents } from "@/lib/product-analytics/analytics-events";
import { z } from "zod";

import { createReservationInstantAccessUrl } from "@/lib/customer-auth/instant-access";
import { getCustomerSession } from "@/lib/customer-auth/session";
import { createReservationPaymentSessionForCustomer } from "@/lib/reservations/payment-session";
import {
  canAuthorizeDepositOnline,
  getCustomerDepositView,
} from "@/lib/reservations/util.customer-deposit";
import { getEffectiveReservationMode } from "@/lib/reservation-mode";
import { log } from "@/lib/evlog";
import { sendRequestCancelledEmail } from "@/lib/email/send-request-cancelled-email";
import { cancelTulipContractForReservation } from "@/lib/integrations/tulip/contracts";
import { getStorefrontUrl } from "@/lib/storefront-url";

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const reservationActionInputSchema = z.object({
  storeSlug: z.string().trim().min(1).max(255),
  reservationId: z.string().length(21),
});

/**
 * The full store row (owner notification channels included) and the
 * customer session scoped to it. Error keys are bare (`tErrors(key)`).
 */
const resolveCustomerStore = async (storeSlug: string) => {
  const store = await db.query.stores.findFirst({
    where: eq(stores.slug, storeSlug),
  });
  if (!store) return { error: "storeNotFound" as const };

  const session = await getCustomerSession(store.id);
  if (!session) return { error: "unauthorized" as const };

  return { store, session };
};

export async function createReservationPaymentSession(storeSlug: string, reservationId: string) {
  const parsed = reservationActionInputSchema.safeParse({
    storeSlug,
    reservationId,
  });
  if (!parsed.success) return { error: "invalidData" };

  const resolved = await resolveCustomerStore(parsed.data.storeSlug);
  if ("error" in resolved) return { error: resolved.error };

  return createReservationPaymentSessionForCustomer(
    parsed.data.storeSlug,
    parsed.data.reservationId,
    resolved.session.customerId,
    "account_page",
  );
}

export async function acceptQuote(storeSlug: string, reservationId: string) {
  const parsed = reservationActionInputSchema.safeParse({
    storeSlug,
    reservationId,
  });
  if (!parsed.success) return { error: "invalidData" };

  const resolved = await resolveCustomerStore(parsed.data.storeSlug);
  if ("error" in resolved) return { error: resolved.error };
  const { store, session } = resolved;

  const reservation = await db.query.reservations.findFirst({
    where: and(
      eq(reservations.id, reservationId),
      eq(reservations.storeId, store.id),
      eq(reservations.customerId, session.customerId),
    ),
    with: {
      customer: true,
      items: true,
    },
  });

  if (!reservation) {
    return { error: "reservationNotFound" };
  }

  if (reservation.status !== "quote") {
    return { error: "invalidStatus" };
  }

  let accepted = false;
  try {
    accepted = await db.transaction(
      async (tx) => {
        const result = await tx
          .update(reservations)
          .set({ status: "confirmed", updatedAt: new Date() })
          .where(
            and(
              eq(reservations.id, reservationId),
              eq(reservations.storeId, store.id),
              eq(reservations.customerId, session.customerId),
              eq(reservations.status, "quote"),
            ),
          );

        if ((result[0]?.affectedRows ?? 0) === 0) {
          return false;
        }

        await checkExistingReservationInventory(tx, reservationId, store.id);
        await consumeReservationStock(tx, reservationId, store.id);
        await validateReservationContract(tx, reservationId, store.id, "quote_acceptance");
        await tx.insert(reservationActivity).values({
          id: nanoid(),
          reservationId,
          activityType: "quote_accepted",
          metadata: { source: "quote_acceptance", actor: "customer" },
          createdAt: new Date(),
        });

        return true;
      },
      { isolationLevel: "read committed" },
    );
  } catch (error) {
    if (error instanceof ConsumableStockError || error instanceof ReservationInventoryError) {
      return { error: error.message };
    }
    throw error;
  }

  if (!accepted) {
    return { error: "invalidStatus" };
  }

  await markReservationForCalendarSync(store.id, reservationId);

  await captureProductServerEvent({
    distinctId: session.customerId,
    event: productAnalyticsEvents.quoteAccepted,
    properties: {
      feature: "customer_account",
      surface: "storefront",
      store_id: store.id,
      reservation_id: reservationId,
      customer_id: session.customerId,
      source: "customer_account",
      reservation_mode: getEffectiveReservationMode(store),
      catalog_line_count: reservation.items.length,
      total_amount_cents: toAnalyticsAmountCents(reservation.totalAmount),
      deposit_amount_cents: toAnalyticsAmountCents(reservation.depositAmount),
      currency: store.settings?.currency || "PLN",
    },
  });

  let paymentUrl: string | null = null;
  if (getEffectiveReservationMode(store) === "payment") {
    const paymentSession = await createReservationPaymentSessionForCustomer(
      storeSlug,
      reservationId,
      session.customerId,
      "quote_acceptance",
    );
    if (paymentSession.success) {
      paymentUrl = paymentSession.paymentUrl;
    } else if (paymentSession.error !== "errors.alreadyPaid") {
      log.error(
        "reservation",
        `quote payment session failed (${reservationId}): ${paymentSession.error}`,
      );
    }
  }

  // Pay-as-you-go: an accepted quote is now a confirmed, billable location. If an
  // online payment session was created, the webhook upgrades this manual pending fee
  // to an online collected fee using the Stripe application-fee metadata.
  try {
    await Promise.all([
      recordReservationFee({
        storeId: store.id,
        reservationId,
        source: "manual",
      }),
      ...(reservation.source === "marketplace"
        ? [
            recordMarketplaceFee({
              storeId: store.id,
              reservationId,
              source: "manual",
            }),
          ]
        : []),
    ]);
  } catch (error) {
    log.error("payg", `accepted-quote fee failed (${reservationId}): ${describeError(error)}`);
  }

  // Notify the store owner
  dispatchNotification("reservation_confirmed", {
    store: {
      id: store.id,
      name: store.name,
      email: store.email,
      discordWebhookUrl: store.discordWebhookUrl,
      ownerPhone: store.ownerPhone,
      notificationSettings: store.notificationSettings,
      settings: store.settings,
    },
    reservation: {
      id: reservationId,
      number: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate ?? reservation.startDate,
      totalAmount: parseFloat(reservation.totalAmount),
    },
    customer: {
      firstName: reservation.customer.firstName,
      lastName: reservation.customer.lastName,
      email: reservation.customer.email,
      phone: reservation.customer.phone,
    },
  }).catch((error) => {
    log.error("reservation", `quote accepted notification failed: ${describeError(error)}`);
  });

  // Walk-in customers may not have an email address, so only create a magic link when present.
  if (reservation.customer.email) {
  // Notify the customer with confirmation email
  const reservationUrl = getStorefrontUrl(storeSlug, `/account/reservations/${reservationId}`);

  const emailItems = reservation.items.map((item) => ({
    name: item.productSnapshot?.name || "Product",
    quantity: item.quantity,
    unitPrice: parseFloat(item.unitPrice),
    totalPrice: parseFloat(item.totalPrice),
  }));

  try {
    const contractUrl = reservation.customer.email
      ? await createReservationInstantAccessUrl({
          storeId: store.id,
          storeSlug,
          customerEmail: reservation.customer.email,
          reservationId,
          redirectPath: `/account/reservations/${reservationId}/contract`,
        })
      : reservationUrl;
    const termsUrl = store.cgv?.trim() ? getStorefrontUrl(storeSlug, "/terms") : null;

    dispatchCustomerNotification("customer_quote_accepted", {
      store: {
        id: store.id,
        name: store.name,
        email: store.email,
        logoUrl: store.logoUrl,
        darkLogoUrl: store.darkLogoUrl,
        address: store.address,
        phone: store.phone,
        theme: store.theme,
        settings: store.settings,
        emailSettings: store.emailSettings,
        customerNotificationSettings: store.customerNotificationSettings,
      },
      customer: {
        id: reservation.customer.id,
        firstName: reservation.customer.firstName,
        lastName: reservation.customer.lastName,
        email: reservation.customer.email,
        phone: reservation.customer.phone,
      },
      reservation: {
        id: reservationId,
        number: reservation.number,
        startDate: reservation.startDate,
        endDate: reservation.endDate ?? reservation.startDate,
        totalAmount: parseFloat(reservation.totalAmount),
        subtotalAmount: parseFloat(reservation.subtotalAmount),
        depositAmount: parseFloat(reservation.depositAmount),
      },
      items: emailItems,
      reservationUrl,
      contractUrl,
      termsUrl,
      paymentUrl,
    }).catch((error) => {
      log.error("reservation", `quote accepted customer email failed: ${describeError(error)}`);
    });
  } catch (error) {
    log.error("reservation", `quote accepted customer email failed: ${describeError(error)}`);
  }
  }

  revalidatePath(`/${storeSlug}/account`);
  revalidatePath(`/${storeSlug}/account/reservations/${reservationId}`);
  return { success: true, paymentUrl };
}

export async function declineQuote(storeSlug: string, reservationId: string) {
  const parsed = reservationActionInputSchema.safeParse({
    storeSlug,
    reservationId,
  });
  if (!parsed.success) return { error: "invalidData" };

  const resolved = await resolveCustomerStore(parsed.data.storeSlug);
  if ("error" in resolved) return { error: resolved.error };
  const { store, session } = resolved;

  const reservation = await db.query.reservations.findFirst({
    where: and(
      eq(reservations.id, reservationId),
      eq(reservations.storeId, store.id),
      eq(reservations.customerId, session.customerId),
    ),
    with: {
      customer: true,
    },
  });

  if (!reservation) {
    return { error: "reservationNotFound" };
  }

  if (reservation.status !== "quote") {
    return { error: "invalidStatus" };
  }

  // Move to declined
  await db
    .update(reservations)
    .set({ status: "declined", updatedAt: new Date() })
    .where(eq(reservations.id, reservationId));
  await markReservationForCalendarSync(store.id, reservationId);

  // Pay-as-you-go: void the pending reservation fee — the customer declined the quote,
  // so it must not be invoiced at month-end. (No-op if no fee / already collected.)
  try {
    await voidReservationFee(reservationId);
  } catch (error) {
    log.error("payg", `declined-quote fee void failed (${reservationId}): ${describeError(error)}`);
  }

  // Log activity
  await db.insert(reservationActivity).values({
    id: nanoid(),
    reservationId,
    activityType: "quote_declined",
    metadata: { source: "quote_decline", actor: "customer" },
    createdAt: new Date(),
  });

  await captureProductServerEvent({
    distinctId: session.customerId,
    event: productAnalyticsEvents.quoteDeclined,
    properties: {
      feature: "customer_account",
      surface: "storefront",
      store_id: store.id,
      reservation_id: reservationId,
      customer_id: session.customerId,
      source: "customer_account",
      total_amount_cents: toAnalyticsAmountCents(reservation.totalAmount),
      currency: store.settings?.currency || "PLN",
    },
  });

  // Notify the store owner
  dispatchNotification("reservation_cancelled", {
    store: {
      id: store.id,
      name: store.name,
      email: store.email,
      discordWebhookUrl: store.discordWebhookUrl,
      ownerPhone: store.ownerPhone,
      notificationSettings: store.notificationSettings,
      settings: store.settings,
    },
    reservation: {
      id: reservationId,
      number: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate ?? reservation.startDate,
      totalAmount: parseFloat(reservation.totalAmount),
    },
    customer: {
      firstName: reservation.customer.firstName,
      lastName: reservation.customer.lastName,
      email: reservation.customer.email,
      phone: reservation.customer.phone,
    },
  }).catch((error) => {
    log.error("reservation", `quote declined notification failed: ${describeError(error)}`);
  });

  revalidatePath(`/${storeSlug}/account`);
  revalidatePath(`/${storeSlug}/account/reservations/${reservationId}`);
  return { success: true };
}

export async function cancelReservationRequest(
  storeSlug: string,
  reservationId: string,
  acknowledgePayment = false,
) {
  const parsed = reservationActionInputSchema
    .extend({ acknowledgePayment: z.boolean() })
    .safeParse({ storeSlug, reservationId, acknowledgePayment });
  if (!parsed.success) return { error: "invalidData" };
  const resolved = await resolveCustomerStore(parsed.data.storeSlug);
  if ("error" in resolved) return { error: resolved.error };
  const { store, session } = resolved;
  const scope = and(
    eq(reservations.id, parsed.data.reservationId),
    eq(reservations.storeId, store.id),
    eq(reservations.customerId, session.customerId),
  );
  const reservation = await db.query.reservations.findFirst({
    where: scope,
    columns: {
      id: true,
      number: true,
      startDate: true,
      endDate: true,
      totalAmount: true,
      tulipContractId: true,
    },
    with: { customer: { columns: { firstName: true, lastName: true, email: true, phone: true, companyName: true } } },
  });
  if (!reservation) return { error: "reservationNotFound" };

  const result = await db.transaction(
    async (tx) => {
      const [locked] = await tx
        .select({ status: reservations.status })
        .from(reservations)
        .where(scope)
        .for("update");
      if (!locked) return { error: "reservationNotFound" };
      if (locked.status === "cancelled") return { changed: false };
      if (locked.status !== "pending") return { error: "requestCancellationStatusChanged" };

      const paymentRows = await tx
        .select({ status: payments.status, method: payments.method })
        .from(payments)
        .where(eq(payments.reservationId, reservation.id))
        .for("update");
      // A checkout can still settle asynchronously. Leave its reservation intact.
      if (
        paymentRows.some((payment) => payment.method === "stripe" && payment.status === "pending")
      ) {
        return { error: "requestCancellationPaymentPending" };
      }
      if (
        !parsed.data.acknowledgePayment &&
        paymentRows.some((payment) => ["completed", "authorized"].includes(payment.status))
      ) {
        return { error: "requestCancellationPaymentChanged" };
      }
      const now = new Date();
      await tx.update(reservations).set({ status: "cancelled", updatedAt: now }).where(scope);
      await tx.insert(reservationActivity).values({
        id: nanoid(),
        reservationId: reservation.id,
        activityType: "cancelled",
        metadata: {
          previousStatus: "pending",
          actor: "customer",
          source: "customer_request_cancellation",
        },
        createdAt: now,
      });
      return { changed: true };
    },
    { isolationLevel: "read committed" },
  );
  if ("error" in result) return { error: result.error };

  if (result.changed) {
    await markReservationForCalendarSync(store.id, reservation.id);

    if (reservation.tulipContractId) {
      try {
        await cancelTulipContractForReservation({
          reservationId: reservation.id,
        });
      } catch (error) {
        log.error("reservation", `request insurance cancellation failed: ${describeError(error)}`);
      }
    }
    try {
      await voidReservationFee(reservation.id);
    } catch (error) {
      log.error("payg", `cancelled-request fee void failed: ${describeError(error)}`);
    }
    try {
      await dispatchNotification("reservation_cancelled", {
        store,
        reservation: {
          id: reservation.id,
          number: reservation.number,
          startDate: reservation.startDate,
          endDate: reservation.endDate ?? reservation.startDate,
          totalAmount: Number(reservation.totalAmount),
        },
        customer: {
          firstName: reservation.customer.firstName ?? reservation.customer.companyName ?? "",
          lastName: reservation.customer.lastName ?? "",
          email: reservation.customer.email,
        },
      });
    } catch (error) {
      log.error("reservation", `request cancellation notification failed: ${describeError(error)}`);
    }
  }
  if (
    result.changed &&
    store.email &&
    (store.notificationSettings?.reservation_cancelled?.email ?? true)
  ) {
    try {
      await sendRequestCancelledEmail({
        store: { ...store, email: store.email },
        reservation,
        customer: {
          firstName: reservation.customer.firstName ?? reservation.customer.companyName ?? "",
          lastName: reservation.customer.lastName ?? "",
        },
      });
    } catch (error) {
      log.error("reservation", `request cancellation email failed: ${describeError(error)}`);
    }
  }
  revalidatePath(`/${store.slug}/account`);
  revalidatePath(`/${store.slug}/account/reservations/${reservation.id}`);
  revalidatePath("/dashboard/reservations");
  revalidatePath(`/dashboard/reservations/${reservation.id}`);
  return { success: true };
}

/** The authorisation link stays valid long enough for a 3DS round trip. */
const DEPOSIT_AUTHORIZATION_LINK_TTL_MS = 60 * 60 * 1000;

/**
 * Mints a one-hour access token and returns the deposit authorisation page
 * URL for the customer's own reservation, under the same window the page
 * applies: card payments on, reservation confirmed or under way, no live
 * hold, pickup within the hold's lifetime.
 */
export async function createDepositAuthorizationLink(
  storeSlug: string,
  reservationId: string,
): Promise<{ url: string } | { error: string }> {
  const parsed = reservationActionInputSchema.safeParse({ storeSlug, reservationId });
  if (!parsed.success) return { error: "invalidData" as const };

  const resolved = await resolveCustomerStore(parsed.data.storeSlug);
  if (resolved.error !== undefined) return { error: resolved.error };
  const { store, session } = resolved;

  const reservation = await db.query.reservations.findFirst({
    columns: {
      id: true,
      status: true,
      startDate: true,
      depositAmount: true,
      depositStatus: true,
      depositAuthorizationExpiresAt: true,
    },
    where: and(
      eq(reservations.id, parsed.data.reservationId),
      eq(reservations.storeId, store.id),
      eq(reservations.customerId, session.customerId),
    ),
    with: {
      payments: {
        columns: {
          type: true,
          status: true,
          method: true,
          amount: true,
          notes: true,
          paidAt: true,
          createdAt: true,
        },
      },
    },
  });
  if (!reservation) return { error: "reservationNotFound" as const };
  if (!session.customer.email) return { error: "emailRequired" as const };

  const allowed = canAuthorizeDepositOnline({
    view: getCustomerDepositView(reservation),
    status: reservation.status,
    startDate: reservation.startDate,
    stripeActive: Boolean(store.stripeAccountId) && store.stripeChargesEnabled === true,
  });
  if (!allowed) return { error: "depositAuthorizationUnavailable" as const };

  const token = nanoid(64);
  const now = new Date();
  await db.insert(verificationCodes).values({
    email: session.customer.email,
    storeId: store.id,
    code: "",
    type: "instant_access",
    token,
    reservationId: reservation.id,
    expiresAt: new Date(now.getTime() + DEPOSIT_AUTHORIZATION_LINK_TTL_MS),
    createdAt: now,
  });

  return {
    url: getStorefrontUrl(
      store.slug,
      `/authorize-deposit/${reservation.id}?token=${encodeURIComponent(token)}`,
    ),
  };
}

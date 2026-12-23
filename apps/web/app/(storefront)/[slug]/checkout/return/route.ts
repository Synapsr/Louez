import { NextResponse, type NextRequest } from "next/server";

import { z } from "zod";

import { hasReservationCustomerSession } from "@/lib/customer-auth/reservation-session";
import { log } from "@/lib/evlog";
import { buildCheckoutPaidCookie, checkoutPaidUrl } from "@/lib/reservations/checkout-paid-cookie";
import { checkoutSessionOfPayment } from "@/lib/reservations/checkout-session-of-payment";
import { completeCheckoutPayment } from "@/lib/reservations/complete-checkout-payment";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { getStorefrontUrl } from "@/lib/storefront-url";

const returnQuerySchema = z.object({
  reservation: z.string().trim().min(1).max(64),
  /** Written by Stripe. */
  session_id: z.string().trim().min(1).max(255).nullable(),
  /** Written by Louez, for the store's own processor: the payment whose page it was. */
  payment: z.string().trim().min(1).max(64).nullable(),
});

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Where the storefront checkout's payment page sends the customer back: completes the
 * payment, then lands the customer. Payment completion does not verify ownership of
 * the checkout email, so the return opens no session: only a customer
 * already signed in as the reservation's customer lands on the reservation;
 * anyone else lands on the paid page, which shows nothing of the customer.
 * That page's URL carries nothing anyone could hold: the return hands it the
 * pair in its own short-lived cookie, set here and nowhere else.
 */
export const GET = async (
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) => {
  const { slug } = await params;
  const query = returnQuerySchema.safeParse({
    reservation: request.nextUrl.searchParams.get("reservation"),
    session_id: request.nextUrl.searchParams.get("session_id"),
    payment: request.nextUrl.searchParams.get("payment"),
  });

  if (!query.success) {
    return NextResponse.redirect(getStorefrontUrl(slug, "/"));
  }

  const store = await getStoreBySlug(slug);
  if (!store) {
    return NextResponse.redirect(getStorefrontUrl(slug, "/"));
  }

  const { reservation: reservationId } = query.data;
  const sessionId =
    query.data.session_id ??
    (await checkoutSessionOfPayment(store.id, reservationId, query.data.payment));
  if (!sessionId) {
    return NextResponse.redirect(getStorefrontUrl(slug, "/"));
  }

  // Both landings say « reçu » only once the payment is recorded, so a
  // completion the webhook finishes later lands on the same page.
  const paidLanding = async () => {
    const signedIn = await hasReservationCustomerSession(store.id, reservationId).catch(
      () => false,
    );
    if (signedIn) {
      return NextResponse.redirect(
        getStorefrontUrl(
          slug,
          `/account/reservations/${reservationId}?event=paid&session_id=${encodeURIComponent(sessionId)}`,
        ),
      );
    }
    const response = NextResponse.redirect(checkoutPaidUrl(slug));
    const cookie = buildCheckoutPaidCookie(slug, {
      storeId: store.id,
      reservationId,
      checkoutSessionId: sessionId,
    });
    response.cookies.set(cookie.name, cookie.value, cookie.options);
    return response;
  };

  try {
    const result = await completeCheckoutPayment({
      source: "return",
      storeId: store.id,
      reservationId,
      checkoutSessionId: sessionId,
    });

    if (result.status === "not_paid") {
      return NextResponse.redirect(
        getStorefrontUrl(slug, `/checkout/cancelled?reservation=${reservationId}`),
      );
    }

    // Still being settled there: the paid page says so until it is recorded.
    if (result.status !== "completed" && result.status !== "processing") {
      return NextResponse.redirect(getStorefrontUrl(slug, "/"));
    }
  } catch (error) {
    // The visitor came back from the payment page and Louez could not finish: the
    // webhook or the next read does, and the landing asserts nothing until then.
    log.error("checkout-return", `completion failed: ${describeError(error)}`);
  }

  return paidLanding();
};

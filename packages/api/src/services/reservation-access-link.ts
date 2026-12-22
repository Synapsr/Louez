import { db, reservations, verificationCodes } from "@louez/db";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";

import { reservationErrors } from "../contracts/reservations";
import type { UrlsPort } from "../platform/ports";

const ACCESS_LINK_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * A link to the customer's own page of the reservation, which signs them in
 * for 30 days. The dashboard opens it to see what they see, or copies it.
 */
export async function createReservationAccessLink(input: {
  store: { id: string; slug: string };
  reservationId: string;
  urls: UrlsPort;
}): Promise<{ url: string }> {
  const { store, reservationId } = input;
  const reservation = await db.query.reservations.findFirst({
    where: and(eq(reservations.id, reservationId), eq(reservations.storeId, store.id)),
    columns: { id: true },
    with: { customer: { columns: { email: true } } },
  });
  if (!reservation) throw reservationErrors.notFound(reservationId);

  const token = nanoid(64);
  await db.insert(verificationCodes).values({
    id: nanoid(),
    email: reservation.customer.email,
    storeId: store.id,
    code: "",
    type: "instant_access",
    token,
    reservationId,
    expiresAt: new Date(Date.now() + ACCESS_LINK_TTL_MS),
    createdAt: new Date(),
  });
  return { url: input.urls.storefront(store.slug, `/r/${reservationId}?token=${token}`) };
}

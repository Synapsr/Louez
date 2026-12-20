import { notFound, redirect } from "next/navigation";

import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";

import { getDashboardReservationEditContext } from "@louez/api/services";
import { db, reservations, storeLocations } from "@louez/db";
import type { DeliverySettings } from "@louez/types";

import { getDashboardTulipInsuranceModeFromSettings } from "@/lib/integrations/tulip/settings";
import { resolveTulipIntegrationForStore } from "@/lib/integrations/tulip/state";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import { getCurrentStore } from "@/lib/store-context";

import { EditReservationPageClient } from "./edit-reservation-page-client";
import type { ReservationLocationOption, StoreDeliveryInfo } from "./types";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

interface EditReservationPageProps {
  params: Promise<{ id: string }>;
}

async function loadEditContext(params: Parameters<typeof getDashboardReservationEditContext>[0]) {
  try {
    return await getDashboardReservationEditContext(params);
  } catch (error) {
    if (error instanceof ORPCError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }
}

export default async function EditReservationPage({ params }: EditReservationPageProps) {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const { id } = await params;

  const deliverySettings = (store.settings as Record<string, unknown> | null)?.delivery as
    | DeliverySettings
    | undefined;
  // Reservation, catalogue and availability come through TanStack Query on the
  // client; this server load only seeds the first render. Everything runs at
  // once: each query is a round trip, and waiting on one before the next made
  // opening the editor slow.
  const [initialContext, activeStoreLocations, tulipIntegration, [priced]] = await Promise.all([
    loadEditContext({ reservationId: id, storeId: store.id }),
    deliverySettings?.multiLocationEnabled
      ? db.query.storeLocations.findMany({
          where: and(eq(storeLocations.storeId, store.id), eq(storeLocations.isActive, true)),
          orderBy: (storeLocations, { asc }) => [asc(storeLocations.createdAt)],
        })
      : Promise.resolve([]),
    resolveTulipIntegrationForStore(store.id),
    // The prices being edited are in the reservation's currency, whatever the store's
    // is now.
    db
      .select({ currency: reservations.currency })
      .from(reservations)
      .where(and(eq(reservations.id, id), eq(reservations.storeId, store.id))),
  ]);

  // Only a pending, quote, confirmed or ongoing reservation is edited (T3):
  // any other opens its own page.
  if (!initialContext.editable) {
    redirect(`/dashboard/reservations/${id}`);
  }

  const locationOptions: ReservationLocationOption[] = [
    {
      id: null,
      name: store.name,
      address: store.address ?? null,
      city: null,
      postalCode: null,
      country: store.settings?.country ?? "FR",
    },
    ...activeStoreLocations.map((location) => ({
      id: location.id,
      name: location.name,
      address: location.address,
      city: location.city,
      postalCode: location.postalCode,
      country: location.country,
    })),
  ];

  // Build delivery info from store settings
  const storeDelivery: StoreDeliveryInfo | null =
    deliverySettings?.enabled || deliverySettings?.multiLocationEnabled
      ? {
          settings: deliverySettings,
          latitude: store.latitude ? parseFloat(store.latitude) : null,
          longitude: store.longitude ? parseFloat(store.longitude) : null,
          address: store.address ?? null,
          locations: locationOptions,
        }
      : null;

  return (
    <EditReservationPageClient
      reservationId={id}
      initialContext={initialContext}
      currency={reservationCurrency(priced?.currency ?? null, store.settings)}
      tulipInsuranceMode={getDashboardTulipInsuranceModeFromSettings(tulipIntegration.settings)}
      storeSettings={store.settings || null}
      storeDelivery={storeDelivery}
    />
  );
}

import { eq } from "drizzle-orm";

import { db, stores } from "@louez/db";
import { getDeliveryAvailability } from "@louez/utils";

/** How a store hands its rentals over now, for each product's handover (`productHandoverOf`). */
export async function readStoreDeliveryAvailability(storeId: string) {
  const [store] = await db
    .select({
      settings: stores.settings,
      latitude: stores.latitude,
      longitude: stores.longitude,
    })
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1);
  return getDeliveryAvailability(store?.settings?.delivery, {
    latitude: store?.latitude ?? null,
    longitude: store?.longitude ?? null,
  });
}

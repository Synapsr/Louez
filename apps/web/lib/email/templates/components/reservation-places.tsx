import type { getEmailTranslations } from "@/lib/email/i18n";

import { InfoCardItem } from "./info-card";
import type {
  ReservationEmailPlace,
  ReservationEmailPlaceKind,
} from "./util.reservation-email-places";

type CommonMessages = ReturnType<typeof getEmailTranslations>["common"];

interface ReservationPlacesProps {
  places: ReservationEmailPlace[];
  /** The e-mail's `common` messages, which name each kind of place. */
  messages: CommonMessages;
  /** Under the dates, the places read as secondary facts. */
  quiet?: boolean;
}

const LABEL_KEYS = {
  delivery: "deliveryAddress",
  collection: "collectionAddress",
  deliveryAndCollection: "deliveryAndCollectionAddress",
  pickup: "pickupAddress",
  return: "returnAddress",
  pickupAndReturn: "pickupAndReturnAddress",
} as const satisfies Record<ReservationEmailPlaceKind, keyof CommonMessages>;

/**
 * The reservation's places inside an {@link InfoCard} or a
 * {@link ReservationPeriod}: a store's name above its address, the customer's
 * own address alone, a location recorded without an address by its name alone.
 */
export function ReservationPlaces({ places, messages, quiet = false }: ReservationPlacesProps) {
  return (
    <>
      {places.map((place) => (
        <InfoCardItem
          key={place.kind}
          label={messages[LABEL_KEYS[place.kind]]}
          quiet={quiet}
          value={
            place.name && place.address ? (
              <>
                {place.name}
                <br />
                {place.address}
              </>
            ) : (
              (place.name ?? place.address)
            )
          }
        />
      ))}
    </>
  );
}

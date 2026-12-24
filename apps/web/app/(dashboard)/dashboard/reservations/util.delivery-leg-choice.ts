/** A delivery leg as the edit form holds it, or as the edit sends it. */
export interface DeliveryLegPlace {
  method: string;
  latitude?: number | null;
  longitude?: number | null;
}

const isCoordinate = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** The place chosen for an address, null without both coordinates. A coordinate of 0 is a coordinate. */
export const chosenPlaceOf = ({
  latitude,
  longitude,
}: Pick<DeliveryLegPlace, "latitude" | "longitude">) =>
  isCoordinate(latitude) && isCoordinate(longitude) ? { latitude, longitude } : null;

/**
 * Whether a leg goes to an address with no place chosen. Such a leg has no
 * distance, so any save would price it at zero: the edit saves no address
 * leg without both coordinates, whether it changed it or not.
 */
export const lacksChosenPlace = (leg: DeliveryLegPlace) =>
  leg.method === "address" && chosenPlaceOf(leg) === null;

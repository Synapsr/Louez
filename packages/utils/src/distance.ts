import type { DeliverySettings, DistanceRate, DistanceUnit } from "@louez/types";

/**
 * Distances are measured, sent and stored in kilometres. A store prices and
 * shows them in its own unit, through `distanceInUnit` alone: the distance the
 * customer reads is the one the fee and the maximum distance are computed from.
 */

const KM_PER_MILE = 1.609344;

/** Countries whose road signs are in miles. */
const MILE_COUNTRIES: ReadonlySet<string> = new Set(["US", "GB"]);

const INTL_UNITS = { km: "kilometer", mi: "mile" } as const satisfies Record<DistanceUnit, string>;

const round = (value: number) => Math.round(value * 100) / 100;

/** The unit a new store starts with. Its country changing later never changes it. */
export const getDefaultDistanceUnit = (country: string): DistanceUnit =>
  MILE_COUNTRIES.has(country) ? "mi" : "km";

/** The store's unit: kilometres until it chooses. */
export const getDistanceUnit = (
  delivery: Pick<DeliverySettings, "distanceUnit"> | null | undefined,
): DistanceUnit => delivery?.distanceUnit ?? "km";

/** The store's price per kilometre or per mile, as it typed it. */
export const getPricePerDistanceUnit = (rate: DistanceRate): number =>
  rate.distanceUnit === "mi" ? rate.pricePerMile : rate.pricePerKm;

export const toDistanceRate = (unit: DistanceUnit, price: number): DistanceRate =>
  unit === "mi"
    ? { distanceUnit: "mi", pricePerMile: price }
    : { distanceUnit: "km", pricePerKm: price };

/** A measured distance in the store's unit, to the hundredth: the only rounding it goes through. */
export const distanceInUnit = (distanceKm: number, unit: DistanceUnit): number =>
  round(unit === "mi" ? distanceKm / KM_PER_MILE : distanceKm);

/** A distance the store typed, in kilometres. */
export const distanceToKm = (distance: number, unit: DistanceUnit): number =>
  unit === "mi" ? distance * KM_PER_MILE : distance;

export interface DistanceTerms {
  distanceUnit: DistanceUnit;
  pricePerDistanceUnit: number;
  maximumDistance: number | null;
}

/** The same terms in another unit, to the hundredth: for the store to check before it saves them. */
export const convertDistanceTerms = (terms: DistanceTerms, unit: DistanceUnit): DistanceTerms => {
  if (unit === terms.distanceUnit) return terms;
  const { pricePerDistanceUnit: price, maximumDistance } = terms;
  return {
    distanceUnit: unit,
    pricePerDistanceUnit: round(unit === "mi" ? price * KM_PER_MILE : price / KM_PER_MILE),
    maximumDistance:
      maximumDistance === null
        ? null
        : distanceInUnit(distanceToKm(maximumDistance, terms.distanceUnit), unit),
  };
};

/** A distance already in its unit, as the reader writes it: "10.3 mi", "10,3 km". */
export const formatDistance = (
  distance: number,
  unit: DistanceUnit,
  locale: string,
  maximumFractionDigits = 2,
): string =>
  new Intl.NumberFormat(locale, {
    style: "unit",
    unit: INTL_UNITS[unit],
    unitDisplay: "short",
    maximumFractionDigits,
  }).format(distance);

/** The unit alone, as the reader writes it: "km", "mi", "км". */
export const formatDistanceUnit = (unit: DistanceUnit, locale: string): string =>
  new Intl.NumberFormat(locale, { style: "unit", unit: INTL_UNITS[unit], unitDisplay: "short" })
    .formatToParts(1)
    .find((part) => part.type === "unit")?.value ?? unit;

import type { DeliverySettings, DistanceRate, DistanceUnit } from "@louez/types";

/**
 * Distances are measured, sent and stored in kilometres, to the metre. A store
 * prices and shows them in its own unit, through `distanceInUnit` alone: the
 * distance the customer reads is the one the fee and the maximum distance are
 * computed from.
 */

const KM_PER_MILE = 1.609344;

/** Countries whose road signs are in miles. */
const MILE_COUNTRIES: ReadonlySet<string> = new Set(["US", "GB"]);

const INTL_UNITS = { km: "kilometer", mi: "mile" } as const satisfies Record<DistanceUnit, string>;

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * What a store may set, in either unit. The shortest maximum distance is a
 * hundredth, the smallest one a distance is shown with: a short radius stays
 * valid once converted.
 */
export const DISTANCE_TERMS_LIMITS = {
  pricePerDistanceUnit: { max: 100 },
  maximumDistance: { min: 0.01, max: 500 },
  freeDistance: { max: 500 },
} as const;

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

/** A distance as it is measured, sent and stored: in kilometres, to the metre. */
export const toMeasuredKm = (distanceKm: number): number => Math.round(distanceKm * 1000) / 1000;

/** A measured distance in the store's unit, to the hundredth: the only rounding its price goes through. */
export const distanceInUnit = (distanceKm: number, unit: DistanceUnit): number =>
  round(unit === "mi" ? distanceKm / KM_PER_MILE : distanceKm);

/** A distance the store typed, in kilometres. */
export const distanceToKm = (distance: number, unit: DistanceUnit): number =>
  unit === "mi" ? distance * KM_PER_MILE : distance;

export interface DistanceTerms {
  distanceUnit: DistanceUnit;
  pricePerDistanceUnit: number;
  maximumDistance: number | null;
  /** Null: none is offered. */
  freeDistance: number | null;
}

/**
 * The same terms in another unit, to the hundredth and within what the store
 * may set: for it to check before it saves them.
 */
export const convertDistanceTerms = (terms: DistanceTerms, unit: DistanceUnit): DistanceTerms => {
  if (unit === terms.distanceUnit) return terms;
  const { pricePerDistanceUnit: price, maximumDistance, freeDistance } = terms;
  const convert = (distance: number | null, max: number) =>
    distance === null
      ? null
      : Math.min(distanceInUnit(distanceToKm(distance, terms.distanceUnit), unit), max);
  return {
    distanceUnit: unit,
    pricePerDistanceUnit: Math.min(
      round(unit === "mi" ? price * KM_PER_MILE : price / KM_PER_MILE),
      DISTANCE_TERMS_LIMITS.pricePerDistanceUnit.max,
    ),
    maximumDistance: convert(maximumDistance, DISTANCE_TERMS_LIMITS.maximumDistance.max),
    freeDistance: convert(freeDistance, DISTANCE_TERMS_LIMITS.freeDistance.max),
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

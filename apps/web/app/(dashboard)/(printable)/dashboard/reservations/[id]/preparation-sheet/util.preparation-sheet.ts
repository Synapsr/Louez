import type { PreparationHandoverLeg } from "@louez/api/contracts/reservation-preparation-sheet";
import { formatLocationAddress } from "@louez/utils";

type AddressParts = NonNullable<PreparationHandoverLeg["address"]>;

/** An address on one line: street, postal code and city, then the country. */
export const formatAddress = (parts: AddressParts): string | null =>
  [formatLocationAddress(parts), parts.country].filter(Boolean).join(", ") || null;

/**
 * Where a leg of the handover takes place, on one line: the store location
 * with its address, or the customer's address. Null at the store's own
 * address, or when the address is not known.
 */
export const formatHandoverPlace = (leg: PreparationHandoverLeg): string | null => {
  if (leg.location) {
    return [leg.location.name, formatAddress(leg.location)].filter(Boolean).join(" · ");
  }
  return leg.address ? formatAddress(leg.address) : null;
};

/**
 * A date field's value (`yyyy-MM-dd`, a calendar day) as its midnight in UTC,
 * to format in UTC: the same day wherever the page is read or rendered. Null
 * for a value that is no such day.
 */
export const parseCivilDate = (value: string): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
};

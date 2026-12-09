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

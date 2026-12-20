import { getTulipCoverageSummary } from "@/lib/integrations/tulip/contracts-coverage";
import { hasReservationInsuranceCoverage, isTulipInsuranceCandidateItem } from "@louez/utils";

interface InsuredProductsReservation {
  tulipContractId: string | null;
  tulipContractStatus: string | null;
  items: Array<{
    productId: string | null;
    quantity: number;
    isCustomItem: boolean;
    tulipInsured: boolean | null;
  }>;
}

/**
 * Coverage on the contract and customer account follows the reservation's
 * insurance contract, independently of the store's current public offer.
 */
export const getReservationInsuredProductIds = async (
  reservation: InsuredProductsReservation,
): Promise<Set<string>> => {
  if (!hasReservationInsuranceCoverage(reservation)) return new Set();

  const quoteItems = reservation.items
    .filter(isTulipInsuranceCandidateItem)
    .map(({ productId, quantity }) => ({ productId, quantity }));
  if (quoteItems.length === 0) return new Set();

  const coverage = await getTulipCoverageSummary(quoteItems);
  return new Set(coverage.insuredProductIds);
};

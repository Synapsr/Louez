import type { db, Transaction } from "@louez/db";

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
 * Read through the executor given: a contract reads it with the rest of its
 * content, in one snapshot.
 */
export const getReservationInsuredProductIds = async (
  reservation: InsuredProductsReservation,
  executor?: typeof db | Transaction,
): Promise<Set<string>> => {
  if (!hasReservationInsuranceCoverage(reservation)) return new Set();

  const quoteItems = reservation.items
    .filter(isTulipInsuranceCandidateItem)
    .map(({ productId, quantity }) => ({ productId, quantity }));
  if (quoteItems.length === 0) return new Set();

  const coverage = await getTulipCoverageSummary(quoteItems, executor);
  return new Set(coverage.insuredProductIds);
};

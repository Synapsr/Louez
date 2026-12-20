/** Coverage badges require a contract created for this reservation on every surface. */
export const hasReservationInsuranceCoverage = ({
  tulipContractId,
  tulipContractStatus,
}: {
  tulipContractId: string | null;
  tulipContractStatus: string | null;
}): boolean =>
  Boolean(tulipContractId?.trim()) &&
  (tulipContractStatus === null ||
    tulipContractStatus === "created" ||
    tulipContractStatus === "updated");

interface TulipLine {
  productId?: string | null;
  isCustomItem?: boolean;
  tulipInsured?: boolean | null;
}

/** Before per-line selection and on the storefront, every mapped product follows the contract. */
export function isTulipInsuranceCandidateItem<T extends TulipLine>(
  item: T,
): item is T & { productId: string } {
  return Boolean(item.productId) && !item.isCustomItem && item.tulipInsured !== false;
}

/** Two lines for the same product can have different insurance choices. */
export const isReservationItemInsured = (
  item: TulipLine,
  insuredProductIds: ReadonlySet<string>,
): boolean => isTulipInsuranceCandidateItem(item) && insuredProductIds.has(item.productId);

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

/** Names the insurance line was stored under, before and since the reservation keeps its own amount. */
const LEGACY_INSURANCE_LABELS = ["garantie casse/vol", "breakage/theft coverage"];

function getNormalizedInsuranceItemName(productSnapshot: unknown): string {
  const snapshotName =
    productSnapshot && typeof productSnapshot === "object"
      ? (productSnapshot as { name?: unknown }).name
      : null;

  return typeof snapshotName === "string" ? snapshotName.trim().toLowerCase() : "";
}

/** The line that carries the insurance premium: Louez writes it, no product and no one's price. */
export function isLegacyTulipInsuranceItem(item: {
  isCustomItem: boolean;
  productSnapshot: unknown;
}): boolean {
  if (!item.isCustomItem) {
    return false;
  }

  return LEGACY_INSURANCE_LABELS.includes(getNormalizedInsuranceItemName(item.productSnapshot));
}

function getLegacyTulipInsuranceAmount(
  items: Array<{
    isCustomItem: boolean;
    productSnapshot: unknown;
    totalPrice: string;
  }>,
): number {
  let total = 0;

  for (const item of items) {
    if (!isLegacyTulipInsuranceItem(item)) {
      continue;
    }

    const parsedAmount = Number(item.totalPrice);
    if (Number.isFinite(parsedAmount) && parsedAmount > 0) {
      total += parsedAmount;
    }
  }

  return Math.round(total * 100) / 100;
}

/** The insurance a reservation stores: its own amount, or its line's on a row older than it. */
export function getReservationInsuranceSelection(reservation: {
  tulipInsuranceOptIn: boolean | null;
  tulipInsuranceAmount: string | null;
  items: Array<{
    isCustomItem: boolean;
    productSnapshot: unknown;
    totalPrice: string;
  }>;
}): { optIn: boolean; amount: number } {
  if (reservation.tulipInsuranceOptIn === null && reservation.tulipInsuranceAmount === null) {
    const legacyAmount = getLegacyTulipInsuranceAmount(reservation.items);
    return {
      optIn: legacyAmount > 0,
      amount: legacyAmount,
    };
  }

  const parsedAmount = Number(reservation.tulipInsuranceAmount ?? "0");
  return {
    optIn: reservation.tulipInsuranceOptIn === true,
    amount: Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0,
  };
}

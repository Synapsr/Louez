/**
 * A reservation line the Tulip contract may cover: a catalog product the
 * team did not leave out. `tulipInsured` is chosen line by line on a manual
 * reservation; null (older lines, the storefront) follows the reservation's
 * opt-in, every line as before. Whether the product is mapped to Tulip is
 * the coverage's to say (contracts-coverage.ts).
 */
export function isTulipInsuranceCandidateItem(item: {
  productId: string | null;
  isCustomItem: boolean;
  tulipInsured?: boolean | null;
}): boolean {
  return Boolean(item.productId) && !item.isCustomItem && item.tulipInsured !== false;
}

const LEGACY_INSURANCE_LABELS = ['garantie casse/vol', 'breakage/theft coverage'];

function getNormalizedInsuranceItemName(productSnapshot: unknown): string {
  const snapshotName =
    productSnapshot && typeof productSnapshot === 'object'
      ? (productSnapshot as { name?: unknown }).name
      : null;

  return typeof snapshotName === 'string' ? snapshotName.trim().toLowerCase() : '';
}

export function isLegacyTulipInsuranceItem(item: {
  isCustomItem: boolean;
  productSnapshot: unknown;
}): boolean {
  if (!item.isCustomItem) {
    return false;
  }

  return LEGACY_INSURANCE_LABELS.includes(
    getNormalizedInsuranceItemName(item.productSnapshot),
  );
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

  const parsedAmount = Number(reservation.tulipInsuranceAmount ?? '0');
  return {
    optIn: reservation.tulipInsuranceOptIn === true,
    amount: Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0,
  };
}

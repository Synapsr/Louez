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

interface InsuranceLine {
  isCustomItem: boolean;
  productSnapshot: unknown;
  totalPrice: string;
  /** Outside the tax by rule, as only the insurance is; null or absent on a line that did not record it. */
  taxExempt?: boolean | null;
}

interface InsuredReservation<Item extends InsuranceLine> {
  tulipInsuranceOptIn: boolean | null;
  tulipInsuranceAmount: string | null;
  items: readonly Item[];
}

/** An amount above zero, to the cent; zero for none. */
const toPremium = (amount: string | null): number =>
  Math.max(0, Math.round(Number(amount) * 100) || 0) / 100;

/** The row is older than its own insurance columns: only its lines say it. */
const predatesInsuranceColumns = ({
  tulipInsuranceOptIn,
  tulipInsuranceAmount,
}: Pick<
  InsuredReservation<InsuranceLine>,
  "tulipInsuranceOptIn" | "tulipInsuranceAmount"
>): boolean => tulipInsuranceOptIn === null && tulipInsuranceAmount === null;

/**
 * The lines that carry the insurance premium: Louez writes them, and the
 * reservation counts them in its own amount (`getReservationInsuranceSelection`).
 * The store may type a line of the same name: that one is its own sale. What a
 * line recorded tells them apart; one that recorded nothing is the insurance's
 * only on an insured reservation.
 */
export const getReservationInsuranceItems = <Item extends InsuranceLine>(
  reservation: InsuredReservation<Item>,
): Item[] => {
  const isInsured =
    reservation.tulipInsuranceOptIn === true ||
    toPremium(reservation.tulipInsuranceAmount) > 0 ||
    predatesInsuranceColumns(reservation);
  return reservation.items.filter(
    (item) =>
      item.isCustomItem &&
      LEGACY_INSURANCE_LABELS.includes(getNormalizedInsuranceItemName(item.productSnapshot)) &&
      (item.taxExempt ?? isInsured),
  );
};

/** The insurance a reservation stores: its own amount, or its line's on a row older than it. */
export const getReservationInsuranceSelection = (
  reservation: InsuredReservation<InsuranceLine>,
): { optIn: boolean; amount: number } => {
  if (!predatesInsuranceColumns(reservation)) {
    return {
      optIn: reservation.tulipInsuranceOptIn === true,
      amount: toPremium(reservation.tulipInsuranceAmount),
    };
  }
  const total = getReservationInsuranceItems(reservation).reduce(
    (sum, item) => sum + toPremium(item.totalPrice),
    0,
  );
  const amount = Math.round(total * 100) / 100;
  return { optIn: amount > 0, amount };
};

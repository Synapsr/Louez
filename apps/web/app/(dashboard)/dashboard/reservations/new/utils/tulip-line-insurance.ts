import type { TulipPublicMode } from "@louez/types";

/**
 * Whether a product of the reservation is insured: never without Tulip or
 * for a product not mapped to it, always in required mode, else the team's
 * choice for it, or the default a product added now takes.
 */
export const isProductInsured = (params: {
  mode: TulipPublicMode;
  insurable: boolean;
  choice: boolean | undefined;
  defaultInsured: boolean;
}): boolean => {
  if (params.mode === "no_public" || !params.insurable) return false;
  if (params.mode === "required") return true;
  return params.choice ?? params.defaultInsured;
};

/**
 * What a new reservation's insurable products start at: insured whenever the
 * team can insure (required, and optional — a store hidden on its storefront
 * reads as optional here), as production's single checkbox did.
 */
export const newReservationInsuranceDefault = (mode: TulipPublicMode): boolean =>
  mode !== "no_public";

/** The lines Tulip is asked to quote: the insured products' lines only. */
export const insuredQuoteItems = (
  lines: ReadonlyArray<{ productId: string; quantity: number }>,
  isInsured: (productId: string) => boolean,
): Array<{ productId: string; quantity: number }> =>
  lines
    .filter((line) => line.productId && line.quantity > 0 && isInsured(line.productId))
    .map((line) => ({ productId: line.productId, quantity: line.quantity }));

/** How the insurance reads in the summary. */
export type TulipInsuranceDisplay =
  | { state: "none" }
  | { state: "awaitingCustomer"; insuredCount: number }
  | { state: "loading"; insuredCount: number }
  | { state: "included"; insuredCount: number }
  /** `estimated`: priced before the customer is chosen, with the store as the renter. */
  | { state: "amount"; insuredCount: number; amount: number; estimated: boolean }
  | { state: "unavailable"; insuredCount: number };

export const tulipInsuranceDisplay = (params: {
  insuredCount: number;
  hasCustomer: boolean;
  isLoading: boolean;
  inclusionEnabled: boolean;
  amount: number;
  /** The quote asked for a customer (a store without a contact e-mail to estimate with). */
  needsCustomer?: boolean;
}): TulipInsuranceDisplay => {
  const { insuredCount } = params;
  if (insuredCount === 0) return { state: "none" };
  if (params.isLoading) return { state: "loading", insuredCount };
  if (params.inclusionEnabled) return { state: "included", insuredCount };
  if (params.amount > 0) {
    return { state: "amount", insuredCount, amount: params.amount, estimated: !params.hasCustomer };
  }
  if (!params.hasCustomer && params.needsCustomer)
    return { state: "awaitingCustomer", insuredCount };
  return { state: "unavailable", insuredCount };
};

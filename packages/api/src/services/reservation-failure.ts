import type { CheckoutFieldIssue } from "@louez/validations";

import type { MissingRequiredAccessory } from "./required-accessories";

// A reservation step that did not go through: a translation key with its
// params, and structured details. Checkout, the dashboard and the inventory
// check answer with it.

export type ReservationErrorParams = Record<string, string | number>;

export type ReservationFailureDetails =
  | {
      code: "required_accessories_missing";
      missingAccessories: MissingRequiredAccessory[];
    }
  | {
      /** Custom fields the checkout asked: every issue, the error names the first. */
      code: "checkout_fields_invalid";
      issues: CheckoutFieldIssue[];
    }
  | {
      /** Products to pick up and products to deliver cannot share one booking. */
      code: "delivery_mode_conflict";
      pickupOnlyProductIds: string[];
      deliveryOnlyProductIds: string[];
    }
  | {
      /** Products whose delivery mode the booking's legs do not suit. */
      code: "delivery_mode_refused";
      productIds: string[];
    };

/** Every non-success outcome of the reservation pipeline (translation key + params). */
export type ReservationFailure = {
  ok: false;
  error: string;
  params?: ReservationErrorParams;
  details?: ReservationFailureDetails;
};

export const failReservation = (
  error: string,
  params?: ReservationErrorParams,
  details?: ReservationFailureDetails,
): ReservationFailure => ({
  ok: false,
  error,
  ...(params ? { params } : {}),
  ...(details ? { details } : {}),
});

/**
 * The lines a failure is due to: those of the products its details name, or
 * every line when it names none of them (a failure of the whole booking).
 */
export const linesAtFault = <Line extends { productId: string }>(
  lines: readonly Line[],
  details: ReservationFailureDetails | undefined,
): Line[] => {
  const named =
    details?.code === "delivery_mode_conflict"
      ? [...details.pickupOnlyProductIds, ...details.deliveryOnlyProductIds]
      : details?.code === "delivery_mode_refused"
        ? details.productIds
        : [];
  const atFault = lines.filter((line) => named.includes(line.productId));
  return atFault.length > 0 ? atFault : [...lines];
};

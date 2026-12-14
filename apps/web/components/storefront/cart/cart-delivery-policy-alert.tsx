"use client";

import { AlertCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@louez/ui";
import type { CartDeliveryPolicy } from "@louez/utils";

import type { CartDeliveryProduct } from "@/contexts/cart-context";

interface CartDeliveryPolicyAlertProps {
  policy: CartDeliveryPolicy<CartDeliveryProduct>;
  className?: string;
}

const namesOf = (products: readonly CartDeliveryProduct[]): string =>
  products.map((product) => product.name).join(", ");

/**
 * Why one booking cannot hold this cart, naming the products: some to pick
 * up and others to deliver (two reservations), or some the store cannot
 * deliver. Nothing for a cart that can be booked.
 */
export const CartDeliveryPolicyAlert = ({ policy, className }: CartDeliveryPolicyAlertProps) => {
  const tErrors = useTranslations("errors");

  if (policy.kind !== "conflict" && policy.kind !== "delivery_unavailable") {
    return null;
  }

  return (
    <Alert variant="error" className={className} data-slot="cart-delivery-policy-alert">
      <AlertCircleIcon />
      <AlertDescription>
        {policy.kind === "conflict"
          ? tErrors("deliveryModeConflict", {
              pickupOnly: namesOf(policy.pickupOnly),
              deliveryOnly: namesOf(policy.deliveryOnly),
            })
          : policy.deliveryOnly.length > 0
            ? tErrors("deliveryUnavailableForProducts", { products: namesOf(policy.deliveryOnly) })
            : tErrors("deliveryRequired")}
      </AlertDescription>
    </Alert>
  );
};

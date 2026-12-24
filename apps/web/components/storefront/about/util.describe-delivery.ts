import type { DeliverySettings } from "@louez/types";
import {
  deliveryPriceBeforeAddress,
  formatCurrency,
  formatDistance,
  formatDistanceUnit,
  getDistanceUnit,
} from "@louez/utils";

import { deliveryPriceLabel } from "@/lib/storefront/util.delivery-price-label";

type Translate = (key: string, values?: Record<string, string | number>) => string;

interface DescribeDeliveryFormat {
  /** The `storefront.about` messages. */
  t: Translate;
  /** The `storefront.checkout` messages: the page and the checkout say the same price. */
  tCheckout: Translate;
  currency: string;
  locale: string;
}

/** The store's delivery in one line: how it is offered, how far, and what it costs. */
export const describeDelivery = (
  delivery: DeliverySettings,
  { t, tCheckout, currency, locale }: DescribeDeliveryFormat,
): string => {
  const unit = getDistanceUnit(delivery);
  const parts: string[] = [
    delivery.mode === "included"
      ? t("deliveryIncluded")
      : delivery.mode === "required"
        ? t("deliveryRequired")
        : t("deliveryOptional"),
  ];
  if (delivery.maximumDistance) {
    parts.push(
      t("deliveryRadius", { distance: formatDistance(delivery.maximumDistance, unit, locale) }),
    );
  }
  // No order yet: only a free delivery amount of 0 is reached.
  const price = deliveryPriceBeforeAddress(delivery, 0);
  if (price.kind === "included") return parts.join(" · ");
  parts.push(
    deliveryPriceLabel(price, {
      t: tCheckout,
      formatMoney: (amount, options) => formatCurrency(amount, currency, locale, options),
      formatDistance: (distance) => formatDistance(distance, unit, locale),
      unitLabel: formatDistanceUnit(unit, locale),
    }),
  );
  if (price.kind !== "free" && delivery.freeDeliveryThreshold !== null) {
    parts.push(
      t("deliveryFree", {
        amount: formatCurrency(delivery.freeDeliveryThreshold, currency, locale),
      }),
    );
  }
  return parts.join(" · ");
};

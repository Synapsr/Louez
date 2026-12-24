import type { DeliverySettings } from "@louez/types";
import { formatCurrency, formatDistance, getDistanceUnit } from "@louez/utils";

/** The store's delivery in one line: how it is offered, how far, and what it costs. */
export const describeDelivery = (
  delivery: DeliverySettings,
  t: (key: string, values?: Record<string, string | number>) => string,
  currency: string,
  locale: string,
): string => {
  const parts: string[] = [
    delivery.mode === "included"
      ? t("deliveryIncluded")
      : delivery.mode === "required"
        ? t("deliveryRequired")
        : t("deliveryOptional"),
  ];
  if (delivery.maximumDistance) {
    parts.push(
      t("deliveryRadius", {
        distance: formatDistance(delivery.maximumDistance, getDistanceUnit(delivery), locale),
      }),
    );
  }
  // Free from 0: every delivery is, and no price is a starting one.
  const isAlwaysFree = delivery.mode === "included" || delivery.freeDeliveryThreshold === 0;
  if (isAlwaysFree) return parts.join(" · ");
  if (delivery.freeDeliveryThreshold != null) {
    parts.push(
      t("deliveryFree", {
        amount: formatCurrency(delivery.freeDeliveryThreshold, currency, locale),
      }),
    );
  } else if (delivery.minimumFee > 0 && !delivery.freeDistance) {
    // With a distance offered, a trip may be free: the minimum fee is no starting price.
    parts.push(
      t("deliveryFrom", { amount: formatCurrency(delivery.minimumFee, currency, locale) }),
    );
  }
  return parts.join(" · ");
};

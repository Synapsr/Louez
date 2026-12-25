import type { DeliveryPrice, FormatCurrencyOptions } from "@louez/utils";

/** A price per kilometre or per mile holds up to four decimals: two would show €0.004 as free. */
const RATE_FRACTION_DIGITS = 4;

interface DeliveryPriceFormat {
  /** The `storefront.checkout` messages. */
  t: (
    key: "included" | "free" | "deliveryFreeDistance",
    values?: Record<string, string | number>,
  ) => string;
  formatMoney: (amount: number, options?: FormatCurrencyOptions) => string;
  /** A distance in the store's unit, as the reader writes it. */
  formatDistance: (distance: number) => string;
  /** The store's unit alone: "km", "mi". */
  unitLabel: string;
}

/** A delivery's price announced before its address is known: "Free", "First 10 km free", "€1.50/km". */
export const deliveryPriceLabel = (
  price: DeliveryPrice,
  { t, formatMoney, formatDistance, unitLabel }: DeliveryPriceFormat,
): string => {
  switch (price.kind) {
    case "included":
    case "free":
      return t(price.kind);
    case "freeDistance":
      return t("deliveryFreeDistance", {
        distance: formatDistance(price.distance),
        count: price.distance,
      });
    case "flat":
      return formatMoney(price.fee);
    case "rate":
      return `${formatMoney(price.pricePerUnit, { maximumFractionDigits: RATE_FRACTION_DIGITS })}/${unitLabel}`;
  }
};

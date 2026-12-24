import type { LegMethod } from "@louez/types";

import type {
  CustomItem,
  DeliveryAddress,
  Product,
  ProductPricingDetails,
  ReservationLocationOption,
  SelectedProduct,
} from "../types";

export interface ReservationRecapItemLine {
  id: string;
  name: string;
  quantity: number;
  /** Rendered as `Axis: value` chips; empty for products without booking axes. */
  attributes: string[];
  total: number;
  /** The admin replaced the computed price on this line. */
  hasPriceOverride: boolean;
  /** The product's first image, shown small beside the line; none for a custom item. */
  imageUrl: string | null;
  isCustomItem: boolean;
}

export interface ReservationRecapDeliveryLeg {
  method: LegMethod;
  /** Store name for a pickup, formatted address for a delivery, `null` when unresolved. */
  label: string | null;
  /** Null when both legs share an amount set by hand. */
  fee: number | null;
}

interface BuildRecapItemLinesParams {
  selectedProducts: SelectedProduct[];
  customItems: CustomItem[];
  products: Product[];
  getProductPricingDetails: (
    product: Product,
    selectedItem?: SelectedProduct,
  ) => ProductPricingDetails;
  getCustomItemTotal: (item: CustomItem) => number;
}

function formatLineAttributes(
  attributes: SelectedProduct["selectedAttributes"],
  axes: Product["bookingAttributeAxes"],
): string[] {
  if (!attributes) {
    return [];
  }

  // Named by the product's axis ("Pointure: 38"), never its technical key,
  // and in the axis order the products step uses.
  const sortedAxes = (axes ?? []).slice().sort((a, b) => a.position - b.position);
  const rank = (key: string) => {
    const index = sortedAxes.findIndex((axis) => axis.key === key);
    return index === -1 ? sortedAxes.length : index;
  };

  return Object.entries(attributes)
    .filter(([, value]) => Boolean(value?.trim()))
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, "en"))
    .map(
      ([key, value]) => `${sortedAxes.find((axis) => axis.key === key)?.label ?? key}: ${value}`,
    );
}

/**
 * Flattens product lines and custom items into a single ordered recap list.
 * Lines whose product is missing from the catalogue are dropped — they carry
 * no price in the totals either.
 */
export function buildRecapItemLines({
  selectedProducts,
  customItems,
  products,
  getProductPricingDetails,
  getCustomItemTotal,
}: BuildRecapItemLinesParams): ReservationRecapItemLine[] {
  const productLines = selectedProducts.flatMap<ReservationRecapItemLine>((line) => {
    const product = products.find((item) => item.id === line.productId);
    if (!product) {
      return [];
    }

    const pricing = getProductPricingDetails(product, line);

    return [
      {
        id: line.lineId,
        name: product.name,
        quantity: line.quantity,
        attributes: formatLineAttributes(line.selectedAttributes, product.bookingAttributeAxes),
        total: pricing.lineSubtotal,
        hasPriceOverride: pricing.hasPriceOverride,
        imageUrl: product.images?.[0] ?? null,
        isCustomItem: false,
      },
    ];
  });

  const customLines = customItems.map<ReservationRecapItemLine>((item) => ({
    id: item.id,
    name: item.name,
    quantity: item.quantity,
    attributes: [],
    total: getCustomItemTotal(item),
    hasPriceOverride: false,
    imageUrl: null,
    isCustomItem: true,
  }));

  return [...productLines, ...customLines];
}

interface BuildRecapDeliveryLegParams {
  method: LegMethod;
  locationId: string | null;
  address: DeliveryAddress;
  fee: number | null;
  locations: ReservationLocationOption[];
}

/**
 * Resolves one delivery leg to what the recap shows: where it happens and
 * what it costs. Store legs fall back to the first location, mirroring the
 * delivery step's own selection.
 */
export function buildRecapDeliveryLeg({
  method,
  locationId,
  address,
  fee,
  locations,
}: BuildRecapDeliveryLegParams): ReservationRecapDeliveryLeg {
  if (method === "address") {
    const label = [address.address, address.postalCode, address.city]
      .map((part) => part.trim())
      .filter(Boolean)
      .join(", ");

    return { method, label: label || null, fee };
  }

  const location = locations.find((item) => item.id === locationId) ?? locations[0];

  return { method, label: location?.name ?? null, fee };
}

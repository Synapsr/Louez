import type { DeliverySettings, ProductDeliveryMode } from "@louez/types";

/**
 * How a store hands its rentals over, as checkout reads its delivery
 * settings and each product's delivery mode: the storefront, its checkout,
 * the dashboard, the server that checks a booking, the API and the launch
 * checklist share it.
 */

type Coordinate = number | string | null | undefined;

const toCoordinate = (value: Coordinate): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** Whether the store's coordinates are set and on the map: address delivery is measured from them. */
export function hasUsableStoreCoordinates(latitude: Coordinate, longitude: Coordinate): boolean {
  const lat = toCoordinate(latitude);
  const lng = toCoordinate(longitude);
  return lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export interface DeliveryAvailability {
  /** Delivery is on in the store's settings, coordinates or not. */
  enabled: boolean;
  /** Delivery to an address can be booked: delivery is on and the store has usable coordinates. */
  addressDelivery: boolean;
  /**
   * Delivery is on in a delivery-only mode (required, included): the server
   * refuses a booking collected at the store or a pickup point.
   */
  deliveryOnly: boolean;
  /** Delivery is free, included in the price. */
  deliveryIncluded: boolean;
  /** Customers may choose among the store's pickup points. */
  multiLocation: boolean;
  /**
   * Products may set their own pickup or delivery: delivery is on and the
   * store lets them (`perProductDeliveryModeEnabled`). Otherwise every product
   * follows the store, whatever mode it keeps for when they may again.
   */
  perProductMode: boolean;
}

export function getDeliveryAvailability(
  settings: DeliverySettings | null | undefined,
  store: { latitude: Coordinate; longitude: Coordinate },
): DeliveryAvailability {
  const mode = settings?.mode ?? "optional";
  const enabled = Boolean(settings?.enabled);
  return {
    enabled,
    addressDelivery: enabled && hasUsableStoreCoordinates(store.latitude, store.longitude),
    deliveryOnly: enabled && (mode === "required" || mode === "included"),
    deliveryIncluded: mode === "included",
    multiLocation: Boolean(settings?.multiLocationEnabled),
    perProductMode: enabled && Boolean(settings?.perProductDeliveryModeEnabled),
  };
}

/**
 * The mode a product sets for itself, as far as its store lets it: `inherit`
 * while products may not set one (`perProductMode`), and for a row or a cart
 * line without one.
 */
export function getProductOwnDeliveryMode(
  deliveryMode: ProductDeliveryMode | null | undefined,
  availability: Pick<DeliveryAvailability, "perProductMode">,
): ProductDeliveryMode {
  return availability.perProductMode ? (deliveryMode ?? "inherit") : "inherit";
}

/** How one product is handed over once the store's settings are applied. */
export type EffectiveProductDeliveryMode = Exclude<ProductDeliveryMode, "inherit">;

export interface ProductDeliveryResolution {
  mode: EffectiveProductDeliveryMode;
  /**
   * The product must be delivered and the store cannot deliver it (delivery
   * on, without usable coordinates): it cannot be booked, and is never
   * switched to a pickup instead.
   */
  deliveryUnavailable: boolean;
}

/** A product's delivery mode, as its store lets it set one (`getProductOwnDeliveryMode`). */
export function resolveProductDeliveryMode(
  deliveryMode: ProductDeliveryMode | null | undefined,
  availability: DeliveryAvailability,
): ProductDeliveryResolution {
  const mode = ((): EffectiveProductDeliveryMode => {
    switch (getProductOwnDeliveryMode(deliveryMode, availability)) {
      case "pickup_only":
        return "pickup_only";
      case "delivery_only":
        return "delivery_only";
      case "optional":
        return availability.addressDelivery ? "optional" : "pickup_only";
      case "inherit":
        if (availability.deliveryOnly) return "delivery_only";
        return availability.addressDelivery ? "optional" : "pickup_only";
    }
  })();
  return { mode, deliveryUnavailable: mode === "delivery_only" && !availability.addressDelivery };
}

export interface DeliveryModeProduct {
  id: string;
  deliveryMode?: ProductDeliveryMode | null;
}

/**
 * How a cart of products is handed over, both legs alike:
 * - 'optional': the customer chooses (the minimum order for delivery applies)
 * - 'pickup_only': at the store or a pickup point, never at an address
 * - 'delivery_only': at an address both ways (no minimum order: nothing else is offered)
 * - 'delivery_unavailable': products must be delivered and the store cannot deliver them
 * - 'conflict': products to pick up and products to deliver cannot share one booking
 */
export type CartDeliveryPolicy<Product extends DeliveryModeProduct = DeliveryModeProduct> =
  | { kind: "optional" }
  | { kind: "pickup_only"; pickupOnly: Product[] }
  | { kind: "delivery_only"; deliveryOnly: Product[] }
  | { kind: "delivery_unavailable"; deliveryOnly: Product[] }
  | { kind: "conflict"; pickupOnly: Product[]; deliveryOnly: Product[] };

export type CartDeliveryPolicyKind = CartDeliveryPolicy["kind"];

/**
 * The policy of one booking holding these products, each counted once. An
 * empty cart follows the store, as a product that inherits its settings.
 * Products the store cannot deliver are named before a conflict: splitting
 * the cart would not make them bookable.
 */
export function resolveCartDeliveryPolicy<Product extends DeliveryModeProduct>(
  products: readonly Product[],
  availability: DeliveryAvailability,
): CartDeliveryPolicy<Product> {
  const seen = new Set<string>();
  const pickupOnly: Product[] = [];
  const deliveryOnly: Product[] = [];
  for (const product of products) {
    if (seen.has(product.id)) continue;
    seen.add(product.id);
    const { mode } = resolveProductDeliveryMode(product.deliveryMode, availability);
    if (mode === "pickup_only") pickupOnly.push(product);
    if (mode === "delivery_only") deliveryOnly.push(product);
  }

  const storeMode = resolveProductDeliveryMode("inherit", availability).mode;
  const imposesPickup = products.length > 0 ? pickupOnly.length > 0 : storeMode === "pickup_only";
  const imposesDelivery =
    products.length > 0 ? deliveryOnly.length > 0 : storeMode === "delivery_only";

  if (imposesDelivery && !availability.addressDelivery) {
    return { kind: "delivery_unavailable", deliveryOnly };
  }
  if (imposesDelivery && imposesPickup) return { kind: "conflict", pickupOnly, deliveryOnly };
  if (imposesDelivery) return { kind: "delivery_only", deliveryOnly };
  if (imposesPickup) return { kind: "pickup_only", pickupOnly };
  return { kind: "optional" };
}

/**
 * The badge the storefront shows on a product: only on one that sets its own
 * pickup or delivery (`getProductOwnDeliveryMode`). A product that follows the
 * store, or leaves the choice to the customer, shows none, so a store's
 * catalog looks the same until it lets a product set one and a product does.
 */
export function getProductDeliveryBadge(
  deliveryMode: ProductDeliveryMode | null | undefined,
  availability: Pick<DeliveryAvailability, "perProductMode">,
): "pickup_only" | "delivery_only" | null {
  const own = getProductOwnDeliveryMode(deliveryMode, availability);
  return own === "pickup_only" || own === "delivery_only" ? own : null;
}

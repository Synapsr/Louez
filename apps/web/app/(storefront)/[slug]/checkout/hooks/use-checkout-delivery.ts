import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import type { DeliverySettings, LegMethod } from "@louez/types";
import {
  calculateTotalDeliveryFee,
  deliveryPriceBeforeAddress,
  getDeliveryAvailability,
  getDistanceUnit,
  isDeliveryOrderAmountEligible,
  resolveCartDeliveryPolicy,
  validateDelivery,
} from "@louez/utils";
import { useFormatDistance } from "@/hooks/use-format-distance";
import type { CartDeliveryProduct } from "@/lib/utils/util.cart-lines";
import { calculateHaversineDistance } from "@/lib/utils/geo";
import { fetchDeliveryDistanceKm } from "@/lib/utils/delivery-distance";

import type { CheckoutLocationOption, DeliveryAddress } from "../checkout.types";

const NO_PRODUCTS: readonly CartDeliveryProduct[] = [];

const DEFAULT_DELIVERY_ADDRESS: DeliveryAddress = {
  address: "",
  city: "",
  postalCode: "",
  country: "FR",
  latitude: null,
  longitude: null,
};

interface UseCheckoutDeliveryParams {
  deliverySettings?: DeliverySettings;
  storeLatitude?: number | null;
  storeLongitude?: number | null;
  /** The cart's products: their delivery modes decide the legs the order may take. */
  products: readonly CartDeliveryProduct[];
  subtotal: number;
  deliveryEligibilitySubtotal?: number;
  locations?: CheckoutLocationOption[];
  /** Optional local distance service for supplied-data views. */
  resolveDistance?: (
    params: Parameters<typeof fetchDeliveryDistanceKm>[1],
  ) => number | Promise<number>;
}

export const useCheckoutDelivery = ({
  deliverySettings,
  storeLatitude,
  storeLongitude,
  products,
  subtotal,
  deliveryEligibilitySubtotal = subtotal,
  locations = [],
  resolveDistance,
}: UseCheckoutDeliveryParams) => {
  const t = useTranslations("storefront.checkout");
  const { formatDistance } = useFormatDistance(getDistanceUnit(deliverySettings));
  const queryClient = useQueryClient();

  // The same reading as the server's check and the store's launch checklist:
  // the store's settings, then what the cart's products allow.
  const availability = useMemo(
    () =>
      getDeliveryAvailability(deliverySettings, {
        latitude: storeLatitude,
        longitude: storeLongitude,
      }),
    [deliverySettings, storeLatitude, storeLongitude],
  );
  const deliveryPolicy = useMemo(
    () => resolveCartDeliveryPolicy(products, availability),
    [availability, products],
  );
  const isMultiLocationEnabled = availability.multiLocation;
  const isAddressDeliveryEnabled =
    availability.addressDelivery &&
    (deliveryPolicy.kind === "optional" || deliveryPolicy.kind === "delivery_only");
  const isPickupAllowed =
    deliveryPolicy.kind === "optional" || deliveryPolicy.kind === "pickup_only";
  const isDeliveryEnabled = isAddressDeliveryEnabled || (isMultiLocationEnabled && isPickupAllowed);
  const isDeliveryForced = deliveryPolicy.kind === "delivery_only";
  const isDeliveryIncluded = availability.deliveryIncluded;
  // Only a delivery the customer chooses has a minimum order.
  const isDeliveryAmountEligible =
    !deliverySettings ||
    isDeliveryOrderAmountEligible(
      deliveryEligibilitySubtotal,
      deliverySettings,
      deliveryPolicy.kind,
    );
  const canDeliverToAddress = isAddressDeliveryEnabled && isDeliveryAmountEligible;
  /** Products that keep the order at a pickup in a store that otherwise delivers. */
  const pickupOnlyProducts =
    deliveryPolicy.kind === "pickup_only" && availability.addressDelivery
      ? deliveryPolicy.pickupOnly
      : NO_PRODUCTS;

  // --- Outbound leg state ---
  const [outboundMethod, setOutboundMethod] = useState<LegMethod>(
    isDeliveryForced ? "address" : "store",
  );
  const [pickupLocationId, setPickupLocationId] = useState<string | null>(null);
  const [outboundAddress, setOutboundAddress] = useState<DeliveryAddress>(DEFAULT_DELIVERY_ADDRESS);
  const [outboundDistance, setOutboundDistance] = useState<number | null>(null);
  const [outboundError, setOutboundError] = useState<string | null>(null);
  const [outboundIsCalculating, setOutboundIsCalculating] = useState(false);

  // --- Return leg state ---
  /**
   * Most renters bring the equipment back where they collected it, so the
   * return leg mirrors the outbound one until they choose otherwise. Mirroring
   * happens in the handlers below rather than in an effect, so the two legs are
   * never briefly out of step.
   */
  const [isReturnSameAsPickup, setIsReturnSameAsPickup] = useState(true);
  const [returnMethod, setReturnMethod] = useState<LegMethod>(
    isDeliveryForced ? "address" : "store",
  );
  const [returnLocationId, setReturnLocationId] = useState<string | null>(null);
  const [returnAddress, setReturnAddress] = useState<DeliveryAddress>(DEFAULT_DELIVERY_ADDRESS);
  const [returnDistance, setReturnDistance] = useState<number | null>(null);
  const [returnError, setReturnError] = useState<string | null>(null);
  const [returnIsCalculating, setReturnIsCalculating] = useState(false);
  const outboundRequestIdRef = useRef(0);
  const returnRequestIdRef = useRef(0);

  // Derive both fees from the latest leg state; concurrent distance responses
  // must not overwrite a total computed from an earlier render.
  const { outboundFee, returnFee, totalFee } =
    deliverySettings && !isDeliveryIncluded
      ? calculateTotalDeliveryFee(
          outboundMethod === "address" && !outboundError && !outboundIsCalculating
            ? outboundDistance
            : null,
          returnMethod === "address" && !returnError && !returnIsCalculating
            ? returnDistance
            : null,
          deliverySettings,
          subtotal,
        )
      : { outboundFee: 0, returnFee: 0, totalFee: 0 };

  // What an address costs while none is known (`deliveryPriceBeforeAddress`).
  const deliveryPrice = useMemo(
    () => (deliverySettings ? deliveryPriceBeforeAddress(deliverySettings, subtotal) : null),
    [deliverySettings, subtotal],
  );

  // An order that must be delivered is delivered and collected: both legs go to an address.
  useEffect(() => {
    if (isDeliveryForced) {
      setOutboundMethod("address");
      setReturnMethod("address");
    }
  }, [isDeliveryForced]);

  // A leg leaves an address the order no longer allows: below the minimum
  // order, or with a product picked up only.
  useEffect(() => {
    if (canDeliverToAddress) {
      return;
    }

    if (outboundMethod === "address") {
      outboundRequestIdRef.current += 1;
      setOutboundMethod("store");
      setOutboundAddress(DEFAULT_DELIVERY_ADDRESS);
      setOutboundDistance(null);
      setOutboundError(null);
      setOutboundIsCalculating(false);
    }

    if (returnMethod === "address") {
      returnRequestIdRef.current += 1;
      setReturnMethod("store");
      setReturnAddress(DEFAULT_DELIVERY_ADDRESS);
      setReturnDistance(null);
      setReturnError(null);
      setReturnIsCalculating(false);
    }
  }, [canDeliverToAddress, outboundMethod, returnMethod]);

  // ---------------------------------------------------------------------------
  // Shared address change handler for a single leg
  // ---------------------------------------------------------------------------
  const handleLegAddressChange = useCallback(
    async (
      leg: "outbound" | "return",
      address: string,
      latitude: number | null,
      longitude: number | null,
    ) => {
      const setAddress = leg === "outbound" ? setOutboundAddress : setReturnAddress;
      const setDistance = leg === "outbound" ? setOutboundDistance : setReturnDistance;
      const setError = leg === "outbound" ? setOutboundError : setReturnError;
      const setIsCalculating =
        leg === "outbound" ? setOutboundIsCalculating : setReturnIsCalculating;
      const requestIdRef = leg === "outbound" ? outboundRequestIdRef : returnRequestIdRef;

      setAddress((prev) => ({ ...prev, address, latitude, longitude }));
      setError(null);
      const requestId = ++requestIdRef.current;

      if (
        latitude === null ||
        longitude === null ||
        storeLatitude === null ||
        storeLatitude === undefined ||
        storeLongitude === null ||
        storeLongitude === undefined ||
        !deliverySettings
      ) {
        setIsCalculating(false);
        setDistance(null);
        return;
      }

      setIsCalculating(true);

      let distance: number;
      try {
        const params = {
          originLatitude: storeLatitude,
          originLongitude: storeLongitude,
          destinationLatitude: latitude,
          destinationLongitude: longitude,
        };
        distance = resolveDistance
          ? await resolveDistance(params)
          : await fetchDeliveryDistanceKm(queryClient, params);
      } catch {
        distance = calculateHaversineDistance(storeLatitude, storeLongitude, latitude, longitude);
      }

      // A newer address change superseded this request: drop the result.
      if (requestId !== requestIdRef.current) {
        return;
      }

      setDistance(distance);
      setIsCalculating(false);

      const validation = validateDelivery(distance, deliverySettings);
      if (!validation.valid) {
        setError(
          t("deliveryTooFar", {
            distance: formatDistance(deliverySettings.maximumDistance ?? 0),
          }),
        );
        return;
      }
    },
    [
      deliverySettings,
      formatDistance,
      queryClient,
      resolveDistance,
      storeLatitude,
      storeLongitude,
      t,
    ],
  );

  // ---------------------------------------------------------------------------
  // Public handlers
  // ---------------------------------------------------------------------------

  const resetLegToStore = useCallback((leg: "outbound" | "return") => {
    const isOutbound = leg === "outbound";
    const requestIdRef = isOutbound ? outboundRequestIdRef : returnRequestIdRef;
    requestIdRef.current += 1;
    (isOutbound ? setOutboundAddress : setReturnAddress)(DEFAULT_DELIVERY_ADDRESS);
    (isOutbound ? setOutboundDistance : setReturnDistance)(null);
    (isOutbound ? setOutboundError : setReturnError)(null);
    (isOutbound ? setOutboundIsCalculating : setReturnIsCalculating)(false);
  }, []);

  const handleOutboundMethodChange = useCallback(
    (method: LegMethod) => {
      setOutboundMethod(method);

      if (method === "store") {
        resetLegToStore("outbound");
      }

      if (isReturnSameAsPickup) {
        setReturnMethod(method);
        if (method === "store") {
          resetLegToStore("return");
          return;
        }
        // The mirrored address arrives with the next outbound address change.
        resetLegToStore("return");
        return;
      }
    },
    [isReturnSameAsPickup, resetLegToStore],
  );

  const handlePickupLocationChange = useCallback(
    (locationId: string | null) => {
      setPickupLocationId(locationId);
      if (isReturnSameAsPickup) {
        setReturnLocationId(locationId);
      }
    },
    [isReturnSameAsPickup],
  );

  const handleReturnMethodChange = useCallback(
    (method: LegMethod) => {
      setReturnMethod(method);

      if (method === "store") {
        resetLegToStore("return");
      }
    },
    [resetLegToStore],
  );

  const handleReturnLocationChange = useCallback((locationId: string | null) => {
    setReturnLocationId(locationId);
  }, []);

  const handleOutboundAddressChange = useCallback(
    (address: string, latitude: number | null, longitude: number | null) => {
      void handleLegAddressChange("outbound", address, latitude, longitude);

      // Same journey back: the distance lookup is cached, so this costs nothing.
      if (isReturnSameAsPickup) {
        void handleLegAddressChange("return", address, latitude, longitude);
      }
    },
    [handleLegAddressChange, isReturnSameAsPickup],
  );

  const handleReturnAddressChange = useCallback(
    (address: string, latitude: number | null, longitude: number | null) => {
      void handleLegAddressChange("return", address, latitude, longitude);
    },
    [handleLegAddressChange],
  );

  /** Point the return leg back at the pickup, or set it free. */
  const handleReturnSameAsPickupChange = useCallback(
    (isSame: boolean) => {
      setIsReturnSameAsPickup(isSame);
      if (!isSame) return;

      setReturnMethod(outboundMethod);
      setReturnLocationId(pickupLocationId);

      if (outboundMethod === "store") {
        resetLegToStore("return");
        return;
      }

      void handleLegAddressChange(
        "return",
        outboundAddress.address,
        outboundAddress.latitude,
        outboundAddress.longitude,
      );
    },
    [handleLegAddressChange, outboundAddress, outboundMethod, pickupLocationId, resetLegToStore],
  );

  /** Whether the continue button should be disabled */
  const hasOutboundAddressError =
    outboundMethod === "address" &&
    (outboundAddress.latitude === null ||
      outboundAddress.longitude === null ||
      Boolean(outboundError));

  const hasReturnAddressError =
    returnMethod === "address" &&
    (returnAddress.latitude === null || returnAddress.longitude === null || Boolean(returnError));

  const canContinue =
    !hasOutboundAddressError &&
    !hasReturnAddressError &&
    !outboundIsCalculating &&
    !returnIsCalculating;

  // A delivery free at any distance needs no address to be known as such.
  const isFeeKnown =
    canContinue ||
    ((deliveryPrice?.kind === "free" || deliveryPrice?.kind === "included") &&
      !outboundError &&
      !returnError);

  return useMemo(
    () => ({
      // What the cart's products allow
      deliveryPolicy,
      pickupOnlyProducts,

      // Feature flags
      isDeliveryEnabled,
      isMultiLocationEnabled,
      isAddressDeliveryEnabled,
      locations,
      isDeliveryForced,
      isDeliveryIncluded,
      isDeliveryAmountEligible,

      // Outbound leg
      outboundMethod,
      pickupLocationId,
      handlePickupLocationChange,
      outboundAddress,
      outboundDistance,
      outboundFee,
      outboundError,
      outboundIsCalculating,
      handleOutboundMethodChange,
      handleOutboundAddressChange,

      // Return leg
      returnMethod,
      returnLocationId,
      isReturnSameAsPickup,
      handleReturnSameAsPickupChange,
      handleReturnLocationChange,
      returnAddress,
      returnDistance,
      returnFee,
      returnError,
      returnIsCalculating,
      handleReturnMethodChange,
      handleReturnAddressChange,

      // Totals
      deliveryPrice,
      isFeeKnown,
      totalFee,
      canContinue,
      isCalculating: outboundIsCalculating || returnIsCalculating,
    }),
    [
      canContinue,
      deliveryPrice,
      isFeeKnown,
      handleOutboundAddressChange,
      handleOutboundMethodChange,
      handlePickupLocationChange,
      handleReturnAddressChange,
      handleReturnMethodChange,
      handleReturnLocationChange,
      handleReturnSameAsPickupChange,
      deliveryPolicy,
      pickupOnlyProducts,
      isDeliveryEnabled,
      isReturnSameAsPickup,
      isMultiLocationEnabled,
      isAddressDeliveryEnabled,
      locations,
      isDeliveryForced,
      isDeliveryIncluded,
      isDeliveryAmountEligible,
      outboundAddress,
      outboundDistance,
      outboundError,
      outboundFee,
      outboundIsCalculating,
      outboundMethod,
      pickupLocationId,
      returnAddress,
      returnDistance,
      returnError,
      returnFee,
      returnIsCalculating,
      returnMethod,
      returnLocationId,
      totalFee,
    ],
  );
};

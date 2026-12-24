import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import type { DeliverySettings, LegMethod } from "@louez/types";
import {
  automaticDeliveryFee,
  calculateTotalDeliveryFee,
  getDeliveryAvailability,
  getDistanceUnit,
  resolveCartDeliveryPolicy,
  resolveDeliveryFee,
  validateDelivery,
} from "@louez/utils";
import { useFormatDistance } from "@/hooks/use-format-distance";
import type { DeliveryCartProduct } from "@/lib/reservations/util.delivery-policy";
import { calculateHaversineDistance } from "@/lib/utils/geo";
import { fetchDeliveryDistanceKm } from "@/lib/utils/delivery-distance";

import type { DeliveryAddress } from "../types";

const NO_PRODUCTS: readonly DeliveryCartProduct[] = [];

const DEFAULT_DELIVERY_ADDRESS: DeliveryAddress = {
  address: "",
  city: "",
  postalCode: "",
  country: "FR",
  latitude: null,
  longitude: null,
};

interface UseNewReservationDeliveryParams {
  deliverySettings?: DeliverySettings;
  storeLatitude?: number | null;
  storeLongitude?: number | null;
  /** The lines alone, as `freeDeliverySubtotal` counts them: no insurance. */
  subtotal: number;
  /** The selected products: their delivery modes decide the legs the reservation may take. */
  products: readonly DeliveryCartProduct[];
}

export function useNewReservationDelivery({
  deliverySettings,
  storeLatitude,
  storeLongitude,
  subtotal,
  products,
}: UseNewReservationDeliveryParams) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const { formatDistance } = useFormatDistance(getDistanceUnit(deliverySettings));
  const queryClient = useQueryClient();

  // The same reading as the checkout and the server: the store's settings,
  // then what the selected products allow.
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
  const isAddressDeliveryEnabled =
    availability.addressDelivery &&
    (deliveryPolicy.kind === "optional" || deliveryPolicy.kind === "delivery_only");
  const isPickupAllowed =
    deliveryPolicy.kind === "optional" || deliveryPolicy.kind === "pickup_only";
  /** Products to pick up and products to deliver, or a delivery the store cannot make. */
  const isDeliveryBlocked =
    deliveryPolicy.kind === "conflict" || deliveryPolicy.kind === "delivery_unavailable";
  const isDeliveryEnabled =
    isAddressDeliveryEnabled ||
    (availability.multiLocation && isPickupAllowed) ||
    isDeliveryBlocked;
  const isDeliveryForced = deliveryPolicy.kind === "delivery_only";
  const isDeliveryIncluded = availability.deliveryIncluded;
  /** Products that keep the reservation at a pickup in a store that otherwise delivers. */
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
  // The address is past the store's maximum distance (its error says so).
  const [outboundTooFar, setOutboundTooFar] = useState(false);
  const [outboundIsCalculating, setOutboundIsCalculating] = useState(false);

  // --- Return leg state ---
  const [returnMethod, setReturnMethod] = useState<LegMethod>(
    isDeliveryForced ? "address" : "store",
  );
  const [returnLocationId, setReturnLocationId] = useState<string | null>(null);
  const [returnAddress, setReturnAddress] = useState<DeliveryAddress>(DEFAULT_DELIVERY_ADDRESS);
  const [returnDistance, setReturnDistance] = useState<number | null>(null);
  const [returnError, setReturnError] = useState<string | null>(null);
  const [returnTooFar, setReturnTooFar] = useState(false);
  // In the back office the owner may deliver past the maximum distance
  // anyway: each leg past it then costs the store's rates over its real distance.
  const [beyondRangeAccepted, setBeyondRangeAccepted] = useState(false);
  // The amount set by hand for both legs; null leaves the fee to the store's rates.
  const [manualFee, setManualFee] = useState<number | null>(null);
  const [returnIsCalculating, setReturnIsCalculating] = useState(false);
  const outboundRequestIdRef = useRef(0);
  const returnRequestIdRef = useRef(0);

  // A reservation that must be delivered is delivered and collected.
  useEffect(() => {
    if (isDeliveryForced) {
      setOutboundMethod("address");
      setReturnMethod("address");
    }
  }, [isDeliveryForced]);

  const isOutboundBeyondRange = outboundMethod === "address" && outboundTooFar;
  const isReturnBeyondRange = returnMethod === "address" && returnTooFar;
  const isBeyondRange = isOutboundBeyondRange || isReturnBeyondRange;
  // Back within reach (or picked up again): the override has nothing left to cover.
  useEffect(() => {
    if (!isBeyondRange) setBeyondRangeAccepted(false);
  }, [isBeyondRange]);

  const hasAddressLeg = outboundMethod === "address" || returnMethod === "address";
  // Nothing goes to an address any more: an amount set by hand goes with the delivery.
  useEffect(() => {
    if (!hasAddressLeg) setManualFee(null);
  }, [hasAddressLeg]);

  // A leg the store refuses to deliver is not priced.
  const isOutboundPriced =
    outboundMethod === "address" && (!outboundError || (outboundTooFar && beyondRangeAccepted));
  const isReturnPriced =
    returnMethod === "address" && (!returnError || (returnTooFar && beyondRangeAccepted));
  // What the store's rates ask for each leg, from the delivery settings and
  // subtotal as they are now: settings read again after a refused creation, or
  // a subtotal that moved, are followed at once. An amount set by hand comes
  // first, one for both legs.
  const fees = useMemo(() => {
    const outboundKm = isOutboundPriced ? outboundDistance : null;
    const returnKm = isReturnPriced ? returnDistance : null;
    const automaticFee = automaticDeliveryFee({ outboundKm, returnKm }, deliverySettings, subtotal);
    const { fee, isManual } = resolveDeliveryFee({
      hasAddressLeg,
      manualFee,
      automaticFee: () => automaticFee,
    });
    const byLeg =
      deliverySettings && automaticFee > 0
        ? calculateTotalDeliveryFee(outboundKm, returnKm, deliverySettings, subtotal)
        : { outboundFee: 0, returnFee: 0 };
    return {
      outboundFee: isManual ? null : byLeg.outboundFee,
      returnFee: isManual ? null : byLeg.returnFee,
      totalFee: fee,
      isFeeManual: isManual,
      automaticFee,
    };
  }, [
    deliverySettings,
    hasAddressLeg,
    isOutboundPriced,
    isReturnPriced,
    manualFee,
    outboundDistance,
    returnDistance,
    subtotal,
  ]);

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
      const setTooFar = leg === "outbound" ? setOutboundTooFar : setReturnTooFar;
      const setIsCalculating =
        leg === "outbound" ? setOutboundIsCalculating : setReturnIsCalculating;
      const requestIdRef = leg === "outbound" ? outboundRequestIdRef : returnRequestIdRef;

      setAddress((prev) => ({ ...prev, address, latitude, longitude }));
      setError(null);
      setTooFar(false);
      const requestId = ++requestIdRef.current;

      if (
        latitude === null ||
        longitude === null ||
        storeLatitude == null ||
        storeLongitude == null ||
        !deliverySettings
      ) {
        setIsCalculating(false);
        setDistance(null);
        return;
      }

      setIsCalculating(true);

      let distance: number;
      try {
        distance = await fetchDeliveryDistanceKm(queryClient, {
          originLatitude: storeLatitude,
          originLongitude: storeLongitude,
          destinationLatitude: latitude,
          destinationLongitude: longitude,
        });
      } catch {
        distance = calculateHaversineDistance(storeLatitude, storeLongitude, latitude, longitude);
      }

      // An answer for an address the person has since replaced changes nothing:
      // the fee follows the distance, and the newer request ends the wait.
      if (requestId !== requestIdRef.current) {
        return;
      }

      setDistance(distance);
      setIsCalculating(false);

      const validation = validateDelivery(distance, deliverySettings);
      if (!validation.valid) {
        setError(
          t("deliveryTooFar", { distance: formatDistance(deliverySettings.maximumDistance ?? 0) }),
        );
        setTooFar(validation.errorKey === "errors.deliveryTooFar");
      }
    },
    [deliverySettings, formatDistance, queryClient, storeLatitude, storeLongitude, t],
  );

  /** Measures the delivery legs again, for a creation refused as changed meanwhile. */
  const remeasure = useCallback(() => {
    if (outboundMethod === "address") {
      void handleLegAddressChange(
        "outbound",
        outboundAddress.address,
        outboundAddress.latitude,
        outboundAddress.longitude,
      );
    }
    if (returnMethod === "address") {
      void handleLegAddressChange(
        "return",
        returnAddress.address,
        returnAddress.latitude,
        returnAddress.longitude,
      );
    }
  }, [handleLegAddressChange, outboundAddress, outboundMethod, returnAddress, returnMethod]);

  const handleOutboundMethodChange = useCallback((method: LegMethod) => {
    setOutboundMethod(method);
    if (method === "store") {
      outboundRequestIdRef.current += 1;
      setOutboundAddress(DEFAULT_DELIVERY_ADDRESS);
      setOutboundDistance(null);
      setOutboundError(null);
      setOutboundTooFar(false);
      setOutboundIsCalculating(false);
    }
  }, []);

  const handleReturnMethodChange = useCallback((method: LegMethod) => {
    setReturnMethod(method);
    if (method === "store") {
      returnRequestIdRef.current += 1;
      setReturnAddress(DEFAULT_DELIVERY_ADDRESS);
      setReturnDistance(null);
      setReturnError(null);
      setReturnTooFar(false);
      setReturnIsCalculating(false);
    }
  }, []);

  // A leg leaves an address the selected products no longer allow.
  useEffect(() => {
    if (isAddressDeliveryEnabled) return;
    if (outboundMethod === "address") handleOutboundMethodChange("store");
    if (returnMethod === "address") handleReturnMethodChange("store");
  }, [
    handleOutboundMethodChange,
    handleReturnMethodChange,
    isAddressDeliveryEnabled,
    outboundMethod,
    returnMethod,
  ]);

  const handlePickupLocationChange = useCallback((locationId: string | null) => {
    setPickupLocationId(locationId);
  }, []);

  const handleReturnLocationChange = useCallback((locationId: string | null) => {
    setReturnLocationId(locationId);
  }, []);

  const handleOutboundAddressChange = useCallback(
    (address: string, latitude: number | null, longitude: number | null) => {
      void handleLegAddressChange("outbound", address, latitude, longitude);
    },
    [handleLegAddressChange],
  );

  const handleReturnAddressChange = useCallback(
    (address: string, latitude: number | null, longitude: number | null) => {
      void handleLegAddressChange("return", address, latitude, longitude);
    },
    [handleLegAddressChange],
  );

  const deliveryOption =
    outboundMethod === "store" && returnMethod === "store"
      ? ("pickup" as const)
      : ("delivery" as const);

  // A leg past the maximum distance stops the creation until the owner accepts it.
  const hasOutboundAddressError =
    outboundMethod === "address" &&
    (outboundAddress.latitude === null ||
      outboundAddress.longitude === null ||
      (Boolean(outboundError) && !(outboundTooFar && beyondRangeAccepted)));

  const hasReturnAddressError =
    returnMethod === "address" &&
    (returnAddress.latitude === null ||
      returnAddress.longitude === null ||
      (Boolean(returnError) && !(returnTooFar && beyondRangeAccepted)));

  const canContinue =
    !isDeliveryBlocked &&
    !hasOutboundAddressError &&
    !hasReturnAddressError &&
    !outboundIsCalculating &&
    !returnIsCalculating;

  return useMemo(
    () => ({
      deliveryPolicy,
      pickupOnlyProducts,
      isDeliveryBlocked,
      isDeliveryEnabled,
      isAddressDeliveryEnabled,
      isDeliveryForced,
      isDeliveryIncluded,

      outboundMethod,
      pickupLocationId,
      outboundAddress,
      outboundDistance,
      outboundError,
      outboundIsCalculating,
      handleOutboundMethodChange,
      handlePickupLocationChange,
      handleOutboundAddressChange,

      returnMethod,
      returnLocationId,
      returnAddress,
      returnDistance,
      returnError,
      returnIsCalculating,
      handleReturnMethodChange,
      handleReturnLocationChange,
      handleReturnAddressChange,

      ...fees,
      setManualFee,
      canContinue,
      deliveryOption,
      remeasure,

      outboundTooFar: outboundMethod === "address" && outboundTooFar,
      returnTooFar: returnMethod === "address" && returnTooFar,
      isBeyondRange,
      beyondRangeAccepted,
      setBeyondRangeAccepted,
    }),
    [
      outboundTooFar,
      returnTooFar,
      isBeyondRange,
      beyondRangeAccepted,
      fees,
      canContinue,
      deliveryOption,
      deliveryPolicy,
      pickupOnlyProducts,
      isDeliveryBlocked,
      isAddressDeliveryEnabled,
      handleOutboundAddressChange,
      handleOutboundMethodChange,
      handlePickupLocationChange,
      handleReturnAddressChange,
      handleReturnMethodChange,
      handleReturnLocationChange,
      isDeliveryEnabled,
      isDeliveryForced,
      isDeliveryIncluded,
      outboundAddress,
      outboundDistance,
      outboundError,
      outboundIsCalculating,
      outboundMethod,
      pickupLocationId,
      remeasure,
      returnAddress,
      returnDistance,
      returnError,
      returnIsCalculating,
      returnMethod,
      returnLocationId,
    ],
  );
}

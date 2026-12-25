import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { DistanceUnit } from "@louez/types";
import { distanceInUnit } from "@louez/utils";

import { fetchDeliveryDistanceKm } from "@/lib/utils/delivery-distance";
import { calculateHaversineDistance } from "@/lib/utils/geo";

const NO_ADDRESS = {
  address: "",
  latitude: null as number | null,
  longitude: null as number | null,
};

interface UseSimulatedDistanceParams {
  storeLatitude: number | null;
  storeLongitude: number | null;
  /** The unit the store counts its distances in, as the form has it. */
  unit: DistanceUnit;
}

/**
 * The trip the simulator prices: a distance set on the slider, or the route to
 * a real address, measured as checkout measures it and read in the store's
 * unit as checkout reads it. The slider's step never rounds what is priced.
 */
export const useSimulatedDistance = ({
  storeLatitude,
  storeLongitude,
  unit,
}: UseSimulatedDistanceParams) => {
  const queryClient = useQueryClient();
  /** In the store's unit; null while the measured trip is the one priced. */
  const [slidDistance, setSlidDistance] = useState<number | null>(10);
  const [testAddress, setTestAddress] = useState(NO_ADDRESS);
  const [measuredKm, setMeasuredKm] = useState<number | null>(null);
  const requestIdRef = useRef(0);
  const distance = slidDistance ?? distanceInUnit(measuredKm ?? 0, unit);

  const measureAddress = useCallback(
    async (address: string, latitude: number | null, longitude: number | null) => {
      const requestId = ++requestIdRef.current;
      setTestAddress({ address, latitude, longitude });
      setSlidDistance(distance);
      setMeasuredKm(null);
      if (
        latitude === null ||
        longitude === null ||
        storeLatitude === null ||
        storeLongitude === null
      ) {
        return;
      }

      const measured = await fetchDeliveryDistanceKm(queryClient, {
        originLatitude: storeLatitude,
        originLongitude: storeLongitude,
        destinationLatitude: latitude,
        destinationLongitude: longitude,
      }).catch(() =>
        calculateHaversineDistance(storeLatitude, storeLongitude, latitude, longitude),
      );
      // An answer for an address replaced since changes nothing.
      if (requestId !== requestIdRef.current) return;
      setMeasuredKm(measured);
      setSlidDistance(null);
    },
    [distance, queryClient, storeLatitude, storeLongitude],
  );

  return { distance, setDistance: setSlidDistance, testAddress, measuredKm, measureAddress };
};

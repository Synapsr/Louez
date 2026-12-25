import { useState, useMemo, useCallback, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import type { LegMethod } from '@louez/types'
import { validateDelivery } from '@louez/utils'

import { calculateHaversineDistance } from '@/lib/utils/geo'
import { fetchDeliveryDistanceKm } from '@/lib/utils/delivery-distance'

import {
  chosenPlaceOf,
  lacksChosenPlace,
} from '@/app/(dashboard)/dashboard/reservations/util.delivery-leg-choice'
import type { ReservationDelivery, StoreDeliveryInfo } from '../types'
import { haveDeliveryLegsChanged, resolveEditDeliveryFees } from '../utils/util.edit-delivery-fees'

/**
 * A leg's error when it goes to an address with no place chosen: it cannot
 * be measured, so the edit cannot be saved until the address is chosen from
 * the list, placed on the map, or the leg is switched to the store.
 */
export const ADDRESS_NOT_CHOSEN = 'addressNotChosen'

const errorOf = (leg: EditedDeliveryLeg) =>
  leg.error ??
  (lacksChosenPlace({
    method: leg.method,
    latitude: leg.address.latitude,
    longitude: leg.address.longitude,
  })
    ? ADDRESS_NOT_CHOSEN
    : null)

export interface DeliveryLegAddress {
  address: string
  city: string
  postalCode: string
  country: string
  latitude: number | null
  longitude: number | null
}

export interface EditedDeliveryLeg {
  method: LegMethod
  locationId: string | null
  address: DeliveryLegAddress
  distance: number | null
  error: string | null
}

export interface DeliveryLegState extends EditedDeliveryLeg {
  /** Null while only the fee of both legs together is known (`resolveEditDeliveryFees`). */
  fee: number | null
}

function buildInitialLegState(
  method: LegMethod,
  locationId: string | null,
  address: string | null,
  city: string | null,
  postalCode: string | null,
  country: string | null,
  latitude: string | null,
  longitude: string | null,
  distanceKm: string | null,
): EditedDeliveryLeg {
  return {
    method,
    locationId,
    address: {
      address: address ?? '',
      city: city ?? '',
      postalCode: postalCode ?? '',
      country: country ?? 'FR',
      latitude: latitude ? parseFloat(latitude) : null,
      longitude: longitude ? parseFloat(longitude) : null,
    },
    distance: distanceKm ? parseFloat(distanceKm) : null,
    error: null,
  }
}

interface UseEditReservationDeliveryParams {
  storeDelivery: StoreDeliveryInfo | null
  initialDelivery: ReservationDelivery
  /** The lines alone, as `freeDeliverySubtotal` counts them: no insurance. */
  subtotal: number
  /** Whether the edit changes something else that prices the reservation (dates, lines, insurance). */
  isRentalChanged: boolean
}

export function useEditReservationDelivery({
  storeDelivery,
  initialDelivery,
  subtotal,
  isRentalChanged,
}: UseEditReservationDeliveryParams) {
  const queryClient = useQueryClient()
  const initialDeliveryFee = parseFloat(initialDelivery.deliveryFee ?? '0')
  const initialManualFee = initialDelivery.deliveryFeeManual ? initialDeliveryFee : null
  // The amount set by hand for both legs; null leaves the fee to the store's rates.
  const [manualFee, setManualFee] = useState(initialManualFee)
  const outboundRequestIdRef = useRef(0)
  const inboundRequestIdRef = useRef(0)

  const [outbound, setOutbound] = useState<EditedDeliveryLeg>(() =>
    buildInitialLegState(
      initialDelivery.outboundMethod,
      initialDelivery.pickupLocationId,
      initialDelivery.deliveryAddress,
      initialDelivery.deliveryCity,
      initialDelivery.deliveryPostalCode,
      initialDelivery.deliveryCountry,
      initialDelivery.deliveryLatitude,
      initialDelivery.deliveryLongitude,
      initialDelivery.deliveryDistanceKm,
    ),
  )

  const [inbound, setInbound] = useState<EditedDeliveryLeg>(() =>
    buildInitialLegState(
      initialDelivery.returnMethod,
      initialDelivery.returnLocationId,
      initialDelivery.returnAddress,
      initialDelivery.returnCity,
      initialDelivery.returnPostalCode,
      initialDelivery.returnCountry,
      initialDelivery.returnLatitude,
      initialDelivery.returnLongitude,
      initialDelivery.returnDistanceKm,
    ),
  )

  const [outboundIsCalculating, setOutboundIsCalculating] = useState(false)
  const [inboundIsCalculating, setInboundIsCalculating] = useState(false)

  const legsChanged = haveDeliveryLegsChanged({ outbound, inbound }, initialDelivery)
  const fees = useMemo(
    () =>
      resolveEditDeliveryFees({
        settings: storeDelivery?.settings,
        legs: { outbound, inbound },
        stored: { fee: initialDeliveryFee, isManual: initialManualFee !== null },
        manualFee,
        subtotal,
        isRepriced: isRentalChanged || legsChanged,
      }),
    [
      storeDelivery,
      outbound,
      inbound,
      initialDeliveryFee,
      initialManualFee,
      manualFee,
      subtotal,
      isRentalChanged,
      legsChanged,
    ],
  )

  const recalculateDistance = useCallback(
    (
      _leg: 'outbound' | 'inbound',
      address: DeliveryLegAddress,
    ): Promise<{ distance: number | null; error: string | null }> => {
      const origin = storeDelivery && chosenPlaceOf(storeDelivery)
      const destination = chosenPlaceOf(address)
      if (!origin || !destination) {
        return Promise.resolve({ distance: null, error: null })
      }

      const distancePromise = fetchDeliveryDistanceKm(queryClient, {
        originLatitude: origin.latitude,
        originLongitude: origin.longitude,
        destinationLatitude: destination.latitude,
        destinationLongitude: destination.longitude,
      }).catch(() =>
        calculateHaversineDistance(
          origin.latitude,
          origin.longitude,
          destination.latitude,
          destination.longitude,
        ),
      )

      return distancePromise.then((distance) => {
        const validation = validateDelivery(distance, storeDelivery.settings)
        if (!validation.valid) {
          return { distance, error: validation.errorKey ?? null }
        }

        return { distance, error: null }
      })
    },
    [queryClient, storeDelivery],
  )

  const setOutboundMethod = useCallback(
    (method: LegMethod) => {
      if (method === 'store') {
        outboundRequestIdRef.current += 1
        setOutboundIsCalculating(false)
        setOutbound((prev) => ({
          ...prev,
          method: 'store',
          distance: null,
          error: null,
        }))
      } else {
        setOutbound((prev) => ({ ...prev, method: 'address' }))
        setOutboundIsCalculating(true)
        const requestId = ++outboundRequestIdRef.current
        void recalculateDistance('outbound', outbound.address).then(({ distance, error }) => {
          if (requestId !== outboundRequestIdRef.current) return
          setOutboundIsCalculating(false)
          setOutbound((prev) => ({ ...prev, distance, error }))
        })
      }
    },
    [outbound.address, recalculateDistance],
  )

  const setOutboundLocationId = useCallback((locationId: string | null) => {
    setOutbound((prev) => ({
      ...prev,
      locationId,
    }))
  }, [])

  const setInboundMethod = useCallback(
    (method: LegMethod) => {
      if (method === 'store') {
        inboundRequestIdRef.current += 1
        setInboundIsCalculating(false)
        setInbound((prev) => ({
          ...prev,
          method: 'store',
          distance: null,
          error: null,
        }))
      } else {
        setInbound((prev) => ({ ...prev, method: 'address' }))
        setInboundIsCalculating(true)
        const requestId = ++inboundRequestIdRef.current
        void recalculateDistance('inbound', inbound.address).then(({ distance, error }) => {
          if (requestId !== inboundRequestIdRef.current) return
          setInboundIsCalculating(false)
          setInbound((prev) => ({ ...prev, distance, error }))
        })
      }
    },
    [inbound.address, recalculateDistance],
  )

  const setInboundLocationId = useCallback((locationId: string | null) => {
    setInbound((prev) => ({
      ...prev,
      locationId,
    }))
  }, [])

  const setOutboundAddress = useCallback(
    (address: DeliveryLegAddress) => {
      const requestId = ++outboundRequestIdRef.current
      setOutboundIsCalculating(true)
      setOutbound((prev) => ({
        ...prev,
        address,
        distance: null,
        error: null,
      }))
      void recalculateDistance('outbound', address).then(({ distance, error }) => {
        if (requestId !== outboundRequestIdRef.current) return
        setOutboundIsCalculating(false)
        setOutbound((prev) => ({
          ...prev,
          address,
          distance,
          error,
        }))
      })
    },
    [recalculateDistance],
  )

  const setInboundAddress = useCallback(
    (address: DeliveryLegAddress) => {
      const requestId = ++inboundRequestIdRef.current
      setInboundIsCalculating(true)
      setInbound((prev) => ({
        ...prev,
        address,
        distance: null,
        error: null,
      }))
      void recalculateDistance('inbound', address).then(({ distance, error }) => {
        if (requestId !== inboundRequestIdRef.current) return
        setInboundIsCalculating(false)
        setInbound((prev) => ({
          ...prev,
          address,
          distance,
          error,
        }))
      })
    },
    [recalculateDistance],
  )

  const hasDeliveryLegs =
    outbound.method === 'address' || inbound.method === 'address'

  // The rule holds only when the form shows and sends its delivery section
  // (a store with delivery or several locations): without one, the person
  // has no field to choose an address in, and the edit neither checks nor
  // rewrites the legs.
  const outboundError = storeDelivery ? errorOf(outbound) : outbound.error
  const inboundError = storeDelivery ? errorOf(inbound) : inbound.error
  const hasErrors = outboundError !== null || inboundError !== null
  const isCalculating = outboundIsCalculating || inboundIsCalculating

  return {
    outbound: { ...outbound, error: outboundError, fee: fees.outboundFee },
    inbound: { ...inbound, error: inboundError, fee: fees.returnFee },
    totalFee: fees.totalFee,
    isFeeManual: fees.isManual,
    automaticFee: fees.automaticFee,
    /** What the edit sends of it: absent while the store left it as it was, or delivers nothing. */
    editedManualFee: hasDeliveryLegs && manualFee !== initialManualFee ? manualFee : undefined,
    setManualFee,
    legsChanged,
    hasDeliveryLegs,
    hasErrors,
    isCalculating,
    isDeliveryIncluded: fees.isIncluded,
    setOutboundMethod,
    setInboundMethod,
    setOutboundLocationId,
    setInboundLocationId,
    setOutboundAddress,
    setInboundAddress,
  }
}

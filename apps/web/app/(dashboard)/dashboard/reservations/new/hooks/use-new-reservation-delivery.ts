import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslations } from 'next-intl'

import type { DeliverySettings, LegMethod } from '@louez/types'
import { getDeliveryAvailability, resolveCartDeliveryPolicy } from '@louez/utils'
import type { DeliveryCartProduct } from '@/lib/reservations/util.delivery-policy'
import {
  calculateTotalDeliveryFee,
  calculateHaversineDistance,
  validateDelivery,
} from '@/lib/utils/geo'
import { fetchDeliveryDistanceKm } from '@/lib/utils/delivery-distance'

import type { DeliveryAddress } from '../types'

const NO_PRODUCTS: readonly DeliveryCartProduct[] = []

const DEFAULT_DELIVERY_ADDRESS: DeliveryAddress = {
  address: '',
  city: '',
  postalCode: '',
  country: 'FR',
  latitude: null,
  longitude: null,
}

interface UseNewReservationDeliveryParams {
  deliverySettings?: DeliverySettings
  storeLatitude?: number | null
  storeLongitude?: number | null
  subtotal: number
  /** The selected products: their delivery modes decide the legs the reservation may take. */
  products: readonly DeliveryCartProduct[]
}

export function useNewReservationDelivery({
  deliverySettings,
  storeLatitude,
  storeLongitude,
  subtotal,
  products,
}: UseNewReservationDeliveryParams) {
  const t = useTranslations('dashboard.reservations.manualForm')
  const queryClient = useQueryClient()

  // The same reading as the checkout and the server: the store's settings,
  // then what the selected products allow.
  const availability = useMemo(
    () =>
      getDeliveryAvailability(deliverySettings, {
        latitude: storeLatitude,
        longitude: storeLongitude,
      }),
    [deliverySettings, storeLatitude, storeLongitude],
  )
  const deliveryPolicy = useMemo(
    () => resolveCartDeliveryPolicy(products, availability),
    [availability, products],
  )
  const isAddressDeliveryEnabled =
    availability.addressDelivery &&
    (deliveryPolicy.kind === 'optional' || deliveryPolicy.kind === 'delivery_only')
  const isPickupAllowed =
    deliveryPolicy.kind === 'optional' || deliveryPolicy.kind === 'pickup_only'
  /** Products to pick up and products to deliver, or a delivery the store cannot make. */
  const isDeliveryBlocked =
    deliveryPolicy.kind === 'conflict' || deliveryPolicy.kind === 'delivery_unavailable'
  const isDeliveryEnabled =
    isAddressDeliveryEnabled || (availability.multiLocation && isPickupAllowed) || isDeliveryBlocked
  const isDeliveryForced = deliveryPolicy.kind === 'delivery_only'
  const isDeliveryIncluded = availability.deliveryIncluded
  /** Products that keep the reservation at a pickup in a store that otherwise delivers. */
  const pickupOnlyProducts =
    deliveryPolicy.kind === 'pickup_only' && availability.addressDelivery
      ? deliveryPolicy.pickupOnly
      : NO_PRODUCTS

  // --- Outbound leg state ---
  const [outboundMethod, setOutboundMethod] = useState<LegMethod>(
    isDeliveryForced ? 'address' : 'store',
  )
  const [pickupLocationId, setPickupLocationId] = useState<string | null>(null)
  const [outboundAddress, setOutboundAddress] = useState<DeliveryAddress>(
    DEFAULT_DELIVERY_ADDRESS,
  )
  const [outboundDistance, setOutboundDistance] = useState<number | null>(null)
  const [outboundError, setOutboundError] = useState<string | null>(null)
  // The address is past the store's maximum distance (its error says so).
  const [outboundTooFar, setOutboundTooFar] = useState(false)
  const [outboundIsCalculating, setOutboundIsCalculating] = useState(false)

  // --- Return leg state ---
  const [returnMethod, setReturnMethod] = useState<LegMethod>(
    isDeliveryForced ? 'address' : 'store',
  )
  const [returnLocationId, setReturnLocationId] = useState<string | null>(null)
  const [returnAddress, setReturnAddress] = useState<DeliveryAddress>(
    DEFAULT_DELIVERY_ADDRESS,
  )
  const [returnDistance, setReturnDistance] = useState<number | null>(null)
  const [returnError, setReturnError] = useState<string | null>(null)
  const [returnTooFar, setReturnTooFar] = useState(false)
  // In the back office the owner may deliver past the maximum distance
  // anyway: the delivery fee is then theirs to set, the whole of it.
  const [beyondRangeAccepted, setBeyondRangeAccepted] = useState(false)
  const [manualDeliveryFee, setManualDeliveryFee] = useState<number | null>(null)
  const [returnIsCalculating, setReturnIsCalculating] = useState(false)
  const outboundRequestIdRef = useRef(0)
  const returnRequestIdRef = useRef(0)

  // A reservation that must be delivered is delivered and collected.
  useEffect(() => {
    if (isDeliveryForced) {
      setOutboundMethod('address')
      setReturnMethod('address')
    }
  }, [isDeliveryForced])

  // The fees, from each leg delivered within reach and the delivery settings
  // and subtotal as they are now: settings read again after a refused
  // creation, or a subtotal that moved, are followed at once.
  const { outboundFee, returnFee } = useMemo(() => {
    if (!deliverySettings || isDeliveryIncluded) return { outboundFee: 0, returnFee: 0 }
    return calculateTotalDeliveryFee(
      outboundMethod === 'address' && !outboundError ? outboundDistance : null,
      returnMethod === 'address' && !returnError ? returnDistance : null,
      deliverySettings,
      subtotal,
    )
  }, [
    deliverySettings,
    isDeliveryIncluded,
    outboundDistance,
    outboundError,
    outboundMethod,
    returnDistance,
    returnError,
    returnMethod,
    subtotal,
  ])
  const isBeyondRange =
    (outboundMethod === 'address' && outboundTooFar) ||
    (returnMethod === 'address' && returnTooFar)
  // Back within reach (or picked up again): the override has nothing left to cover.
  useEffect(() => {
    if (!isBeyondRange) {
      setBeyondRangeAccepted(false)
      setManualDeliveryFee(null)
    }
  }, [isBeyondRange])
  const usesManualFee = isBeyondRange && beyondRangeAccepted
  const totalFee = usesManualFee ? (manualDeliveryFee ?? 0) : outboundFee + returnFee
  /** The fee the owner set for a delivery past the maximum distance, sent with the creation. */
  const beyondRangeFee = usesManualFee && manualDeliveryFee !== null ? manualDeliveryFee : undefined

  const handleLegAddressChange = useCallback(
    async (
      leg: 'outbound' | 'return',
      address: string,
      latitude: number | null,
      longitude: number | null,
    ) => {
      const setAddress = leg === 'outbound' ? setOutboundAddress : setReturnAddress
      const setDistance = leg === 'outbound' ? setOutboundDistance : setReturnDistance
      const setError = leg === 'outbound' ? setOutboundError : setReturnError
      const setTooFar = leg === 'outbound' ? setOutboundTooFar : setReturnTooFar
      const setIsCalculating =
        leg === 'outbound' ? setOutboundIsCalculating : setReturnIsCalculating
      const requestIdRef =
        leg === 'outbound' ? outboundRequestIdRef : returnRequestIdRef

      setAddress((prev) => ({ ...prev, address, latitude, longitude }))
      setError(null)
      setTooFar(false)
      const requestId = ++requestIdRef.current

      if (
        latitude === null ||
        longitude === null ||
        storeLatitude == null ||
        storeLongitude == null ||
        !deliverySettings
      ) {
        setIsCalculating(false)
        setDistance(null)
        return
      }

      setIsCalculating(true)

      let distance: number
      try {
        distance = await fetchDeliveryDistanceKm(queryClient, {
          originLatitude: storeLatitude,
          originLongitude: storeLongitude,
          destinationLatitude: latitude,
          destinationLongitude: longitude,
        })
      } catch {
        distance = calculateHaversineDistance(
          storeLatitude,
          storeLongitude,
          latitude,
          longitude,
        )
      }

      // An answer for an address the person has since replaced changes nothing:
      // the fee follows the distance, and the newer request ends the wait.
      if (requestId !== requestIdRef.current) {
        return
      }

      setDistance(distance)
      setIsCalculating(false)

      const validation = validateDelivery(distance, deliverySettings)
      if (!validation.valid) {
        setError(
          t('deliveryTooFar', { maxKm: deliverySettings.maximumDistance ?? 0 }),
        )
        setTooFar(validation.errorKey === 'errors.deliveryTooFar')
      }
    },
    [deliverySettings, queryClient, storeLatitude, storeLongitude, t],
  )

  /** Measures the delivery legs again, for a creation refused as changed meanwhile. */
  const remeasure = useCallback(() => {
    if (outboundMethod === 'address') {
      void handleLegAddressChange(
        'outbound',
        outboundAddress.address,
        outboundAddress.latitude,
        outboundAddress.longitude,
      )
    }
    if (returnMethod === 'address') {
      void handleLegAddressChange(
        'return',
        returnAddress.address,
        returnAddress.latitude,
        returnAddress.longitude,
      )
    }
  }, [handleLegAddressChange, outboundAddress, outboundMethod, returnAddress, returnMethod])

  const handleOutboundMethodChange = useCallback(
    (method: LegMethod) => {
      setOutboundMethod(method)
      if (method === 'store') {
        outboundRequestIdRef.current += 1
        setOutboundAddress(DEFAULT_DELIVERY_ADDRESS)
        setOutboundDistance(null)
        setOutboundError(null)
        setOutboundTooFar(false)
        setOutboundIsCalculating(false)
      }
    },
    [],
  )

  const handleReturnMethodChange = useCallback(
    (method: LegMethod) => {
      setReturnMethod(method)
      if (method === 'store') {
        returnRequestIdRef.current += 1
        setReturnAddress(DEFAULT_DELIVERY_ADDRESS)
        setReturnDistance(null)
        setReturnError(null)
        setReturnTooFar(false)
        setReturnIsCalculating(false)
      }
    },
    [],
  )

  // A leg leaves an address the selected products no longer allow.
  useEffect(() => {
    if (isAddressDeliveryEnabled) return
    if (outboundMethod === 'address') handleOutboundMethodChange('store')
    if (returnMethod === 'address') handleReturnMethodChange('store')
  }, [
    handleOutboundMethodChange,
    handleReturnMethodChange,
    isAddressDeliveryEnabled,
    outboundMethod,
    returnMethod,
  ])

  const handlePickupLocationChange = useCallback((locationId: string | null) => {
    setPickupLocationId(locationId)
  }, [])

  const handleReturnLocationChange = useCallback((locationId: string | null) => {
    setReturnLocationId(locationId)
  }, [])

  const handleOutboundAddressChange = useCallback(
    (address: string, latitude: number | null, longitude: number | null) => {
      void handleLegAddressChange('outbound', address, latitude, longitude)
    },
    [handleLegAddressChange],
  )

  const handleReturnAddressChange = useCallback(
    (address: string, latitude: number | null, longitude: number | null) => {
      void handleLegAddressChange('return', address, latitude, longitude)
    },
    [handleLegAddressChange],
  )

  const deliveryOption =
    outboundMethod === 'store' && returnMethod === 'store'
      ? ('pickup' as const)
      : ('delivery' as const)

  // A leg past the maximum distance stops the creation until the owner
  // accepts it; then the fee they set is what remains to give.
  const hasOutboundAddressError =
    outboundMethod === 'address' &&
    (outboundAddress.latitude === null ||
      outboundAddress.longitude === null ||
      (Boolean(outboundError) && !(outboundTooFar && usesManualFee)))

  const hasReturnAddressError =
    returnMethod === 'address' &&
    (returnAddress.latitude === null ||
      returnAddress.longitude === null ||
      (Boolean(returnError) && !(returnTooFar && usesManualFee)))

  const canContinue =
    !isDeliveryBlocked &&
    !hasOutboundAddressError &&
    !hasReturnAddressError &&
    !(usesManualFee && manualDeliveryFee === null) &&
    !outboundIsCalculating &&
    !returnIsCalculating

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
      outboundFee,
      outboundError,
      outboundIsCalculating,
      handleOutboundMethodChange,
      handlePickupLocationChange,
      handleOutboundAddressChange,

      returnMethod,
      returnLocationId,
      returnAddress,
      returnDistance,
      returnFee,
      returnError,
      returnIsCalculating,
      handleReturnMethodChange,
      handleReturnLocationChange,
      handleReturnAddressChange,

      totalFee,
      canContinue,
      deliveryOption,
      remeasure,

      outboundTooFar: outboundMethod === 'address' && outboundTooFar,
      returnTooFar: returnMethod === 'address' && returnTooFar,
      isBeyondRange,
      beyondRangeAccepted,
      setBeyondRangeAccepted,
      manualDeliveryFee,
      setManualDeliveryFee,
      beyondRangeFee,
    }),
    [
      outboundTooFar,
      returnTooFar,
      isBeyondRange,
      beyondRangeAccepted,
      manualDeliveryFee,
      beyondRangeFee,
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
      outboundFee,
      outboundIsCalculating,
      outboundMethod,
      pickupLocationId,
      remeasure,
      returnAddress,
      returnDistance,
      returnError,
      returnFee,
      returnIsCalculating,
      returnMethod,
      returnLocationId,
      totalFee,
    ],
  )
}

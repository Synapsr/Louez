'use client'

import { useId, useState } from 'react'
import { MapPin, Store, Truck } from 'lucide-react'
import { useTranslations } from 'next-intl'

import type { DeliverySettings, LegMethod } from '@louez/types'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@louez/ui'
import {
  RadioCard,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardIcon,
  RadioCardTitle,
} from '@louez/ui/components/radio-card'
import { TriangleAlertIcon } from '@louez/ui/icons'
import { cn, formatCurrency, type CartDeliveryPolicy } from '@louez/utils'

import { ReservationStoreLegsSummary } from '@/components/dashboard/reservation-store-legs-summary'
import { resolveStoreLegLocation } from '@/components/dashboard/util.reservation-store-legs'
import { AddressInput } from '@/components/ui/address-input'
import type { DeliveryCartProduct } from '@/lib/reservations/util.delivery-policy'
import { isDeliveryOrderAmountEligible } from '@/lib/utils/geo'

import type { DeliveryAddress, ReservationLocationOption } from '../types'

interface NewReservationStepDeliveryProps {
  deliverySettings?: DeliverySettings
  /** What the selected products allow (`resolveCartDeliveryPolicy`). */
  deliveryPolicy: CartDeliveryPolicy<DeliveryCartProduct>
  /** An address leg can be chosen: the store delivers and the products allow it. */
  isAddressDeliveryEnabled: boolean
  /** Products that keep the reservation at a pickup in a store that otherwise delivers. */
  pickupOnlyProducts: readonly DeliveryCartProduct[]
  subtotal: number
  currency: string
  storeAddress?: string | null
  locations: ReservationLocationOption[]
  isDeliveryForced: boolean
  isDeliveryIncluded: boolean
  // Outbound leg
  outboundMethod: LegMethod
  pickupLocationId: string | null
  outboundAddress: DeliveryAddress
  outboundDistance: number | null
  outboundFee: number
  outboundError: string | null
  onOutboundMethodChange: (method: LegMethod) => void
  onPickupLocationChange: (locationId: string | null) => void
  onOutboundAddressChange: (
    address: string,
    latitude: number | null,
    longitude: number | null,
  ) => void
  // Return leg
  returnMethod: LegMethod
  returnLocationId: string | null
  returnAddress: DeliveryAddress
  returnDistance: number | null
  returnFee: number
  returnError: string | null
  onReturnMethodChange: (method: LegMethod) => void
  onReturnLocationChange: (locationId: string | null) => void
  onReturnAddressChange: (
    address: string,
    latitude: number | null,
    longitude: number | null,
  ) => void
  // Totals
  totalFee: number
}

function DeliveryLeg({
  leg,
  method,
  onMethodChange,
  address,
  onAddressChange,
  distance,
  fee,
  error,
  storeAddress,
  locations,
  selectedLocationId,
  onLocationChange,
  isForced,
  isAddressDeliveryEnabled,
  isDeliveryIncluded,
  currency,
}: {
  leg: 'outbound' | 'return'
  method: LegMethod
  onMethodChange: (method: LegMethod) => void
  address: DeliveryAddress
  onAddressChange: (address: string, lat: number | null, lng: number | null) => void
  distance: number | null
  fee: number
  error: string | null
  storeAddress?: string | null
  locations: ReservationLocationOption[]
  selectedLocationId: string | null
  onLocationChange: (locationId: string | null) => void
  isForced: boolean
  isAddressDeliveryEnabled: boolean
  isDeliveryIncluded: boolean
  currency: string
}) {
  const t = useTranslations('dashboard.reservations.manualForm')
  const legTitleId = useId()
  const selectedLocation =
    locations.find((location) => location.id === selectedLocationId) ??
    locations[0] ??
    null
  const selectedLocationAddress = selectedLocation
    ? [
        selectedLocation.address,
        [selectedLocation.postalCode, selectedLocation.city].filter(Boolean).join(' '),
      ].filter(Boolean).join(', ')
    : storeAddress

  return (
    <div className="space-y-xl">
      <h3 id={legTitleId} className="text-body-m font-medium">
        {leg === 'outbound' ? t('outboundLeg') : t('returnLeg')}
      </h3>

      {/* Method selector */}
      {!isForced && isAddressDeliveryEnabled && (
        <RadioCardGroup
          density="card"
          columns={2}
          aria-labelledby={legTitleId}
          value={method}
          onValueChange={(value) => onMethodChange(value as LegMethod)}
        >
          <RadioCard value="address">
            <RadioCardIcon>
              <Truck />
            </RadioCardIcon>
            <RadioCardContent>
              <RadioCardTitle>{t('deliveryYes')}</RadioCardTitle>
              <RadioCardDescription>
                {leg === 'outbound' ? t('outboundDeliveryDescription') : t('returnDeliveryDescription')}
              </RadioCardDescription>
            </RadioCardContent>
          </RadioCard>
          <RadioCard value="store">
            <RadioCardIcon>
              <Store />
            </RadioCardIcon>
            <RadioCardContent>
              <RadioCardTitle>{t('deliveryNo')}</RadioCardTitle>
              {selectedLocationAddress && (
                <RadioCardDescription>{selectedLocationAddress}</RadioCardDescription>
              )}
            </RadioCardContent>
          </RadioCard>
        </RadioCardGroup>
      )}

      {method === 'store' && locations.length > 1 && (
        <div className="space-y-m">
          <label className="text-body-m font-medium">
            {leg === 'outbound' ? t('pickupLocation') : t('returnLocation')}
          </label>
          <Select
            value={selectedLocationId ?? 'primary'}
            onValueChange={(value) => onLocationChange(value === 'primary' ? null : value)}
          >
            <SelectTrigger className={cn(
              'h-auto min-h-10 w-full min-w-0 max-w-full items-start overflow-hidden',
              'py-m',
              'text-left',
            )}>
              <SelectValue className="min-w-0">
                <span className="block max-w-full truncate text-body-m font-medium">
                  {selectedLocation?.name ?? t('storeLocationFallback')}
                </span>
                {selectedLocationAddress && (
                  <span className="block max-w-full truncate text-body-s text-muted-foreground">
                    {selectedLocationAddress}
                  </span>
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {locations.map((location) => {
                const value = location.id ?? 'primary'
                const locationAddress = [
                  location.address,
                  [location.postalCode, location.city].filter(Boolean).join(' '),
                ].filter(Boolean).join(', ')

                return (
                  <SelectItem key={value} value={value} label={location.name}>
                    <span className="block max-w-full truncate text-body-m font-medium">
                      {location.name}
                    </span>
                    {locationAddress && (
                      <span className="block max-w-full truncate text-body-s text-muted-foreground">
                        {locationAddress}
                      </span>
                    )}
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Forced delivery banner */}
      {isForced && (
        <Alert variant={isDeliveryIncluded ? 'success' : 'neutral'} role="status">
          <Truck />
          <AlertTitle className={cn(isDeliveryIncluded && 'text-success-ink')}>
            {isDeliveryIncluded ? t('deliveryIncludedBanner') : t('deliveryRequiredBanner')}
          </AlertTitle>
        </Alert>
      )}

      {/* Address input */}
      {method === 'address' && (
        <div className="space-y-l">
          <div>
            <label className="text-body-m font-medium">
              {leg === 'outbound' ? t('deliveryAddress') : t('returnAddress')}
            </label>
            <div className="mt-m">
              <AddressInput
                value={address.address}
                latitude={address.latitude}
                longitude={address.longitude}
                onChange={onAddressChange}
                placeholder={leg === 'outbound' ? t('deliveryAddressPlaceholder') : t('returnAddressPlaceholder')}
              />
            </div>
          </div>

          {/* Distance & fee */}
          {distance !== null && !error && (
            <div className="bg-muted corner-m p-l">
              <div className="flex justify-between text-body-m">
                <span className="text-muted-foreground flex items-center gap-s">
                  <MapPin className="h-3.5 w-3.5" />
                  {t('deliveryDistance')}
                </span>
                <span>{distance.toFixed(1)} km</span>
              </div>
              {!isDeliveryIncluded && (
                <div className="mt-xs flex justify-between text-body-m font-medium">
                  <span>{t('deliveryFee')}</span>
                  <span className={fee === 0 ? 'text-reservation-confirmed-text' : ''}>
                    {fee === 0 ? t('free') : formatCurrency(fee, currency)}
                  </span>
                </div>
              )}
              {isDeliveryIncluded && (
                <div className="mt-xs flex justify-between text-body-m font-medium text-reservation-confirmed-text">
                  <span>{t('deliveryFee')}</span>
                  <span>{t('included')}</span>
                </div>
              )}
            </div>
          )}

          {/* Error */}
          {error && (
            <Alert variant="error">
              <TriangleAlertIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>
      )}
    </div>
  )
}

const namesOf = (products: readonly DeliveryCartProduct[]) =>
  products.map((product) => product.name).join(', ')

export function NewReservationStepDelivery({
  deliverySettings,
  deliveryPolicy,
  isAddressDeliveryEnabled,
  pickupOnlyProducts,
  subtotal,
  currency,
  storeAddress,
  locations,
  isDeliveryForced,
  isDeliveryIncluded,
  outboundMethod,
  pickupLocationId,
  outboundAddress,
  outboundDistance,
  outboundFee,
  outboundError,
  onOutboundMethodChange,
  onPickupLocationChange,
  onOutboundAddressChange,
  returnMethod,
  returnLocationId,
  returnAddress,
  returnDistance,
  returnFee,
  returnError,
  onReturnMethodChange,
  onReturnLocationChange,
  onReturnAddressChange,
  totalFee,
}: NewReservationStepDeliveryProps) {
  const t = useTranslations('dashboard.reservations.manualForm')
  const tErrors = useTranslations('errors')
  const [isExpanded, setIsExpanded] = useState(false)
  const hasAnyDelivery = outboundMethod === 'address' || returnMethod === 'address'
  const isCollapsed = !isExpanded && !isDeliveryForced && !hasAnyDelivery
  const deliveryMinimumAmount = deliverySettings?.minimumOrderAmountForDelivery ?? null
  // Only a delivery the customer could have chosen has a minimum order, as
  // the checkout and the server apply it.
  const isBelowDeliveryMinimum =
    deliverySettings !== undefined &&
    deliveryMinimumAmount !== null &&
    !isDeliveryOrderAmountEligible(subtotal, deliverySettings, deliveryPolicy.kind)
  const pickupOnlyNotice =
    pickupOnlyProducts.length > 0 ? (
      <p className="text-body-s text-muted-foreground">
        {t('pickupRequiredBanner', { products: namesOf(pickupOnlyProducts) })}
      </p>
    ) : null

  // Products to pick up and products to deliver, or a delivery the store
  // cannot make: no leg is chosen until the products change.
  if (deliveryPolicy.kind === 'conflict' || deliveryPolicy.kind === 'delivery_unavailable') {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-m">
            <Truck className="h-5 w-5" />
            {t('deliveryTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Alert variant="error">
            <AlertDescription>
              {deliveryPolicy.kind === 'conflict'
                ? tErrors('deliveryModeConflict', {
                    pickupOnly: namesOf(deliveryPolicy.pickupOnly),
                    deliveryOnly: namesOf(deliveryPolicy.deliveryOnly),
                  })
                : deliveryPolicy.deliveryOnly.length > 0
                  ? tErrors('deliveryUnavailableForProducts', {
                      products: namesOf(deliveryPolicy.deliveryOnly),
                    })
                  : tErrors('deliveryRequired')}
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    )
  }

  if (isCollapsed) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-m">
            <Truck className="h-5 w-5" />
            {t('deliveryTitle')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-l">
          {pickupOnlyNotice}
          <ReservationStoreLegsSummary
            pickupLocation={resolveStoreLegLocation({
              locations,
              selectedLocationId: pickupLocationId,
              storeAddress,
              fallbackName: t('storeLocationFallback'),
            })}
            returnLocation={resolveStoreLegLocation({
              locations,
              selectedLocationId: returnLocationId,
              storeAddress,
              fallbackName: t('storeLocationFallback'),
            })}
            onEdit={() => setIsExpanded(true)}
          />
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-m">
          <Truck className="h-5 w-5" />
          {t('deliveryTitle')}
        </CardTitle>
        <CardDescription>{t('deliveryStepDescription')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-xxl">
        {pickupOnlyNotice}

        {hasAnyDelivery && isBelowDeliveryMinimum && (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertDescription>
              {t('deliveryMinimumOverrideWarning', {
                amount: formatCurrency(deliveryMinimumAmount, currency),
              })}
            </AlertDescription>
          </Alert>
        )}

        {/* Outbound leg */}
        <DeliveryLeg
          leg="outbound"
          method={outboundMethod}
          onMethodChange={onOutboundMethodChange}
          address={outboundAddress}
          onAddressChange={onOutboundAddressChange}
          distance={outboundDistance}
          fee={outboundFee}
          error={outboundError}
          storeAddress={storeAddress}
          locations={locations}
          selectedLocationId={pickupLocationId}
          onLocationChange={onPickupLocationChange}
          isForced={isDeliveryForced}
          isAddressDeliveryEnabled={isAddressDeliveryEnabled}
          isDeliveryIncluded={isDeliveryIncluded}
          currency={currency}
        />

        <Separator />

        {/* Return leg */}
        <DeliveryLeg
          leg="return"
          method={returnMethod}
          onMethodChange={onReturnMethodChange}
          address={returnAddress}
          onAddressChange={onReturnAddressChange}
          distance={returnDistance}
          fee={returnFee}
          error={returnError}
          storeAddress={storeAddress}
          locations={locations}
          selectedLocationId={returnLocationId}
          onLocationChange={onReturnLocationChange}
          isForced={isDeliveryForced}
          isAddressDeliveryEnabled={isAddressDeliveryEnabled}
          isDeliveryIncluded={isDeliveryIncluded}
          currency={currency}
        />

        {/* Total fee */}
        {hasAnyDelivery && !isDeliveryIncluded && (
          <>
            <Separator />
            <div className="flex justify-between text-body-l font-heavy">
              <span>{t('totalDeliveryFee')}</span>
              <span className={totalFee === 0 ? 'text-reservation-confirmed-text' : 'text-primary'}>
                {totalFee === 0 ? t('free') : formatCurrency(totalFee, currency)}
              </span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

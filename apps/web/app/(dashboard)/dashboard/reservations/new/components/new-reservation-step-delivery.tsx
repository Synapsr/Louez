"use client";

import { useId, useState } from "react";
import { Store, Truck } from "lucide-react";
import { useTranslations } from "next-intl";

import type { DeliverySettings, LegMethod } from "@louez/types";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  InputPrice,
  Separator,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@louez/ui";
import {
  RadioCard,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardIcon,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import { TriangleAlertIcon } from "@louez/ui/icons";
import { cn, formatCurrency, getDistanceUnit, type CartDeliveryPolicy } from "@louez/utils";

import { ReservationStoreLegsSummary } from "@/components/dashboard/reservation-store-legs-summary";
import { resolveStoreLegLocation } from "@/components/dashboard/util.reservation-store-legs";
import { AddressInput } from "@/components/ui/address-input";
import type { DeliveryCartProduct } from "@/lib/reservations/util.delivery-policy";
import { useFormatDistance } from "@/hooks/use-format-distance";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { isDeliveryOrderAmountEligible } from "@/lib/utils/geo";

import type { DeliveryAddress, ReservationLocationOption } from "../types";

interface NewReservationStepDeliveryProps {
  deliverySettings?: DeliverySettings;
  /** What the selected products allow (`resolveCartDeliveryPolicy`). */
  deliveryPolicy: CartDeliveryPolicy<DeliveryCartProduct>;
  /** An address leg can be chosen: the store delivers and the products allow it. */
  isAddressDeliveryEnabled: boolean;
  /** Products that keep the reservation at a pickup in a store that otherwise delivers. */
  pickupOnlyProducts: readonly DeliveryCartProduct[];
  subtotal: number;
  currency: string;
  storeAddress?: string | null;
  locations: ReservationLocationOption[];
  isDeliveryForced: boolean;
  isDeliveryIncluded: boolean;
  // Outbound leg
  outboundMethod: LegMethod;
  pickupLocationId: string | null;
  outboundAddress: DeliveryAddress;
  outboundDistance: number | null;
  outboundFee: number;
  outboundError: string | null;
  onOutboundMethodChange: (method: LegMethod) => void;
  onPickupLocationChange: (locationId: string | null) => void;
  onOutboundAddressChange: (
    address: string,
    latitude: number | null,
    longitude: number | null,
  ) => void;
  // Return leg
  returnMethod: LegMethod;
  returnLocationId: string | null;
  returnAddress: DeliveryAddress;
  returnDistance: number | null;
  returnFee: number;
  returnError: string | null;
  onReturnMethodChange: (method: LegMethod) => void;
  onReturnLocationChange: (locationId: string | null) => void;
  onReturnAddressChange: (
    address: string,
    latitude: number | null,
    longitude: number | null,
  ) => void;
  // Totals
  totalFee: number;
  /** The folded legs opened with « Modifier » (analytics). */
  onExpand?: () => void;
  // A delivery past the maximum distance, which the owner may accept
  outboundTooFar: boolean;
  returnTooFar: boolean;
  beyondRangeAccepted: boolean;
  onBeyondRangeAcceptedChange: (accepted: boolean) => void;
  /** What the store's rates ask for each leg, past the maximum distance too. */
  outboundTariff: number;
  returnTariff: number;
  /** The owner's fee for a leg past the maximum distance; null follows the rates. */
  manualOutboundFee: number | null;
  onManualOutboundFeeChange: (fee: number | null) => void;
  manualReturnFee: number | null;
  onManualReturnFeeChange: (fee: number | null) => void;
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
  tooFar,
  beyondRangeAccepted,
  onBeyondRangeAcceptedChange,
  tariff,
  manualFee,
  onManualFeeChange,
  minimumBadge,
  formatMeasuredKm,
}: {
  leg: "outbound" | "return";
  method: LegMethod;
  onMethodChange: (method: LegMethod) => void;
  address: DeliveryAddress;
  onAddressChange: (address: string, lat: number | null, lng: number | null) => void;
  distance: number | null;
  fee: number;
  error: string | null;
  storeAddress?: string | null;
  locations: ReservationLocationOption[];
  selectedLocationId: string | null;
  onLocationChange: (locationId: string | null) => void;
  isForced: boolean;
  isAddressDeliveryEnabled: boolean;
  isDeliveryIncluded: boolean;
  currency: string;
  /** The address is past the store's maximum distance. */
  tooFar: boolean;
  beyondRangeAccepted: boolean;
  onBeyondRangeAcceptedChange: (accepted: boolean) => void;
  /** The store's rates over this leg's real distance. */
  tariff: number;
  /** The owner's fee for this leg past the maximum distance; null follows the rates. */
  manualFee: number | null;
  onManualFeeChange: (fee: number | null) => void;
  /** The order minimum a delivery normally asks, shown on its card before it is chosen. */
  minimumBadge: string | null;
  formatMeasuredKm: (distanceKm: number) => string;
}) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const { intl: formatLocale } = useFormatLocale();
  const legTitleId = useId();
  const isBeyondRangeAccepted = Boolean(error) && tooFar && beyondRangeAccepted;
  const selectedLocation =
    locations.find((location) => location.id === selectedLocationId) ?? locations[0] ?? null;
  const selectedLocationAddress = selectedLocation
    ? [
        selectedLocation.address,
        [selectedLocation.postalCode, selectedLocation.city].filter(Boolean).join(" "),
      ]
        .filter(Boolean)
        .join(", ")
    : storeAddress;

  return (
    <div className="space-y-xl">
      <h3 id={legTitleId} className="text-body-m font-medium">
        {leg === "outbound" ? t("outboundLeg") : t("returnLeg")}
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
              <RadioCardTitle className="flex flex-wrap items-center gap-x-s gap-y-xxs">
                {t("deliveryYes")}
                {/* Below the order minimum: said on the card before it is
                    chosen, the warning above once it is. */}
                {minimumBadge && method !== "address" && (
                  <Badge variant="tertiary" size="xs">
                    {minimumBadge}
                  </Badge>
                )}
              </RadioCardTitle>
              <RadioCardDescription>
                {leg === "outbound"
                  ? t("outboundDeliveryDescription")
                  : t("returnDeliveryDescription")}
              </RadioCardDescription>
            </RadioCardContent>
          </RadioCard>
          <RadioCard value="store">
            <RadioCardIcon>
              <Store />
            </RadioCardIcon>
            <RadioCardContent>
              <RadioCardTitle>{t("deliveryNo")}</RadioCardTitle>
              {selectedLocationAddress && (
                <RadioCardDescription>{selectedLocationAddress}</RadioCardDescription>
              )}
            </RadioCardContent>
          </RadioCard>
        </RadioCardGroup>
      )}

      {method === "store" &&
        locations.length > 1 && (
          // A column with a gap, not `space-y`: the select's hidden input comes
          // first and would take the margin meant for its trigger.
          <div className="flex flex-col gap-m">
            <label className="text-body-m font-medium">
              {leg === "outbound" ? t("pickupLocation") : t("returnLocation")}
            </label>
            <Select
              value={selectedLocationId ?? "primary"}
              onValueChange={(value) => onLocationChange(value === "primary" ? null : value)}
            >
              {/* The place's name and its address on one line when there is
                room, the address under it when narrow; the chevron clear of
                the edge. */}
              <SelectTrigger
                className={cn(
                  "h-auto min-h-10 w-full min-w-0 max-w-full items-center overflow-hidden",
                  "py-m pe-l",
                  "text-left",
                )}
              >
                <SelectValue className="flex min-w-0 flex-wrap items-baseline gap-x-m gap-y-xxs">
                  <span className="max-w-full truncate text-body-m font-medium">
                    {selectedLocation?.name ?? t("storeLocationFallback")}
                  </span>
                  {selectedLocationAddress && (
                    <span className="max-w-full truncate text-body-s text-muted-foreground">
                      {selectedLocationAddress}
                    </span>
                  )}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {locations.map((location) => {
                  const value = location.id ?? "primary";
                  const locationAddress = [
                    location.address,
                    [location.postalCode, location.city].filter(Boolean).join(" "),
                  ]
                    .filter(Boolean)
                    .join(", ");

                  return (
                    <SelectItem key={value} value={value} label={location.name}>
                      <span className="flex min-w-0 flex-wrap items-baseline gap-x-m gap-y-xxs">
                        <span className="max-w-full truncate text-body-m font-medium">
                          {location.name}
                        </span>
                        {locationAddress && (
                          <span className="max-w-full truncate text-body-s text-muted-foreground">
                            {locationAddress}
                          </span>
                        )}
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        )}

      {/* Forced delivery banner */}
      {isForced && (
        <Alert variant={isDeliveryIncluded ? "success" : "neutral"} role="status">
          <Truck />
          <AlertTitle className={cn(isDeliveryIncluded && "text-success-ink")}>
            {isDeliveryIncluded ? t("deliveryIncludedBanner") : t("deliveryRequiredBanner")}
          </AlertTitle>
        </Alert>
      )}

      {/* Address input */}
      {method === "address" && (
        <div className="space-y-l">
          <div>
            <label className="text-body-m font-medium">
              {leg === "outbound" ? t("deliveryAddress") : t("returnAddress")}
            </label>
            <div className="mt-m">
              <AddressInput
                value={address.address}
                latitude={address.latitude}
                longitude={address.longitude}
                onChange={onAddressChange}
                placeholder={
                  leg === "outbound"
                    ? t("deliveryAddressPlaceholder")
                    : t("returnAddressPlaceholder")
                }
              />
            </div>
          </div>

          {/* Error. Past the maximum distance, the back office may deliver
              anyway: accepted, its fee is set below. */}
          {error && !isBeyondRangeAccepted && (
            <Alert variant="error">
              <TriangleAlertIcon />
              <AlertDescription>{error}</AlertDescription>
              {tooFar && (
                <AlertAction>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-attr="reservation-delivery-beyond-range"
                    onClick={() => onBeyondRangeAcceptedChange(true)}
                  >
                    {t("beyondRange.accept")}
                  </Button>
                </AlertAction>
              )}
            </Alert>
          )}
          {isBeyondRangeAccepted && (
            <Alert variant="warning">
              <TriangleAlertIcon />
              <AlertDescription>{t("beyondRange.accepted")}</AlertDescription>
              <AlertAction>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onBeyondRangeAcceptedChange(false)}
                >
                  {t("beyondRange.undo")}
                </Button>
              </AlertAction>
            </Alert>
          )}
          {/* The leg's fee on one row: what it is on the left, with the
              distance (and past the maximum distance, the store's rates over
              it), the amount on the right. Past the maximum distance and
              accepted, the amount is the owner's: the rates to start with,
              another one, or offered. */}
          {distance !== null && (!error || isBeyondRangeAccepted) && (
            <div className="bg-muted flex flex-wrap items-center justify-between gap-x-l gap-y-m corner-m px-l py-m">
              <div className="min-w-0 space-y-xxs">
                <p className="text-body-m font-medium">{t("deliveryFee")}</p>
                <p className="text-muted-foreground flex flex-wrap items-center gap-x-s text-body-s">
                  {isBeyondRangeAccepted ? (
                    <>
                      <span>
                        {t("beyondRange.tariff", {
                          amount: formatCurrency(tariff, currency, formatLocale),
                          distance: formatMeasuredKm(distance),
                        })}
                      </span>
                      {manualFee !== null && manualFee !== tariff && (
                        <Button
                          type="button"
                          variant="link"
                          size="sm"
                          className="h-auto p-0! text-body-s"
                          onClick={() => onManualFeeChange(null)}
                        >
                          {t("beyondRange.applyTariff")}
                        </Button>
                      )}
                    </>
                  ) : (
                    <span>{formatMeasuredKm(distance)}</span>
                  )}
                </p>
              </div>
              {isBeyondRangeAccepted ? (
                <div className="ms-auto flex items-center gap-s">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={fee === 0}
                    data-attr="reservation-delivery-offer"
                    onClick={() => onManualFeeChange(0)}
                  >
                    {t("beyondRange.offer")}
                  </Button>
                  <div data-attr="reservation-delivery-manual-fee">
                    <InputPrice
                      className="w-32"
                      value={fee}
                      onValueCommitted={(value) => onManualFeeChange(value)}
                      onEmptyCommitted={() => onManualFeeChange(null)}
                      placeholder="0.00"
                      suffix="€"
                      ariaLabel={t("beyondRange.feeLabel")}
                    />
                  </div>
                </div>
              ) : (
                <span
                  className={cn(
                    "ms-auto text-body-m font-medium tabular-nums",
                    (isDeliveryIncluded || fee === 0) && "text-reservation-confirmed-text",
                  )}
                >
                  {isDeliveryIncluded
                    ? t("included")
                    : fee === 0
                      ? t("free")
                      : formatCurrency(fee, currency, formatLocale)}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const namesOf = (products: readonly DeliveryCartProduct[]) =>
  products.map((product) => product.name).join(", ");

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
  onExpand,
  outboundTooFar,
  returnTooFar,
  beyondRangeAccepted,
  onBeyondRangeAcceptedChange,
  outboundTariff,
  returnTariff,
  manualOutboundFee,
  onManualOutboundFeeChange,
  manualReturnFee,
  onManualReturnFeeChange,
}: NewReservationStepDeliveryProps) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tErrors = useTranslations("errors");
  const { intl: formatLocale } = useFormatLocale();
  const { formatMeasuredKm } = useFormatDistance(getDistanceUnit(deliverySettings));
  const [isExpanded, setIsExpanded] = useState(false);
  const hasAnyDelivery = outboundMethod === "address" || returnMethod === "address";
  const isCollapsed = !isExpanded && !isDeliveryForced && !hasAnyDelivery;
  const deliveryMinimumAmount = deliverySettings?.minimumOrderAmountForDelivery ?? null;
  // Only a delivery the customer could have chosen has a minimum order, as
  // the checkout and the server apply it.
  const isBelowDeliveryMinimum =
    deliverySettings !== undefined &&
    deliveryMinimumAmount !== null &&
    !isDeliveryOrderAmountEligible(subtotal, deliverySettings, deliveryPolicy.kind);
  const minimumBadge = isBelowDeliveryMinimum
    ? t("deliveryMinimumBadge", {
        amount: formatCurrency(deliveryMinimumAmount, currency, formatLocale),
      })
    : null;
  const pickupOnlyNotice =
    pickupOnlyProducts.length > 0 ? (
      <p className="text-body-s text-muted-foreground">
        {t("pickupRequiredBanner", { products: namesOf(pickupOnlyProducts) })}
      </p>
    ) : null;

  // Products to pick up and products to deliver, or a delivery the store
  // cannot make: no leg is chosen until the products change.
  if (deliveryPolicy.kind === "conflict" || deliveryPolicy.kind === "delivery_unavailable") {
    return (
      <div data-attr="reservation-delivery" className="bg-muted/60 space-y-l corner-l p-l">
        <p className="text-body-m font-medium">{t("deliveryTitle")}</p>
        <div>
          <Alert variant="error">
            <AlertDescription>
              {deliveryPolicy.kind === "conflict"
                ? tErrors("deliveryModeConflict", {
                    pickupOnly: namesOf(deliveryPolicy.pickupOnly),
                    deliveryOnly: namesOf(deliveryPolicy.deliveryOnly),
                  })
                : deliveryPolicy.deliveryOnly.length > 0
                  ? tErrors("deliveryUnavailableForProducts", {
                      products: namesOf(deliveryPolicy.deliveryOnly),
                    })
                  : tErrors("deliveryRequired")}
            </AlertDescription>
          </Alert>
        </div>
      </div>
    );
  }

  // Folded at the foot of the page: where the rental is picked up and
  // returned, in one line, its « Modifier » opening the legs here.
  if (isCollapsed) {
    return (
      <div data-attr="reservation-delivery" className="bg-muted/60 space-y-m corner-l px-l py-m">
        {pickupOnlyNotice}
        <ReservationStoreLegsSummary
          pickupLocation={resolveStoreLegLocation({
            locations,
            selectedLocationId: pickupLocationId,
            storeAddress,
            fallbackName: t("storeLocationFallback"),
          })}
          returnLocation={resolveStoreLegLocation({
            locations,
            selectedLocationId: returnLocationId,
            storeAddress,
            fallbackName: t("storeLocationFallback"),
          })}
          onEdit={() => {
            setIsExpanded(true);
            onExpand?.();
          }}
        />
      </div>
    );
  }

  return (
    <div data-attr="reservation-delivery" className="bg-muted/60 space-y-xxl corner-l p-l">
      <div className="space-y-xxs">
        <p className="text-body-m font-medium">{t("deliveryTitle")}</p>
        <p className="text-muted-foreground text-body-s">{t("deliveryStepDescription")}</p>
      </div>
      {pickupOnlyNotice}

      {hasAnyDelivery && isBelowDeliveryMinimum && (
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertDescription>
            {t("deliveryMinimumOverrideWarning", {
              amount: formatCurrency(deliveryMinimumAmount, currency, formatLocale),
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
        tooFar={outboundTooFar}
        beyondRangeAccepted={beyondRangeAccepted}
        onBeyondRangeAcceptedChange={onBeyondRangeAcceptedChange}
        tariff={outboundTariff}
        manualFee={manualOutboundFee}
        onManualFeeChange={onManualOutboundFeeChange}
        minimumBadge={minimumBadge}
        formatMeasuredKm={formatMeasuredKm}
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
        tooFar={returnTooFar}
        beyondRangeAccepted={beyondRangeAccepted}
        onBeyondRangeAcceptedChange={onBeyondRangeAcceptedChange}
        tariff={returnTariff}
        manualFee={manualReturnFee}
        onManualFeeChange={onManualReturnFeeChange}
        minimumBadge={minimumBadge}
        formatMeasuredKm={formatMeasuredKm}
      />

      {/* Total fee */}
      {hasAnyDelivery && !isDeliveryIncluded && (
        <>
          <Separator />
          <div className="flex justify-between text-body-l font-heavy">
            <span>{t("totalDeliveryFee")}</span>
            <span className={totalFee === 0 ? "text-reservation-confirmed-text" : "text-primary"}>
              {totalFee === 0 ? t("free") : formatCurrency(totalFee, currency, formatLocale)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

"use client";

import { Crosshair } from "lucide-react";
import { useTranslations } from "next-intl";

import { Spinner } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import { AddressInput, type AddressInputSource } from "@/components/ui/address-input";
import type { MyLocation } from "@/hooks/use-my-location";

import type { DeliveryAddress } from "../checkout.types";

interface CheckoutDeliveryAddressFieldProps {
  leg: "outbound" | "return";
  address: DeliveryAddress;
  onAddressChange: (address: string, latitude: number | null, longitude: number | null) => void;
  error: string | null;
  isLocating: boolean;
  onLocate: (onResolved: (found: MyLocation) => void) => void;
  /** Delivery area radius in km; null when the store sets no limit. */
  maximumDistance: number | null;
  pricePerKm: string;
  addressSource?: AddressInputSource;
  showMapPicker?: boolean;
  geolocationEnabled?: boolean;
  autoFocus?: boolean;
}

/** Where the equipment is delivered to, or collected from. */
export const CheckoutDeliveryAddressField = ({
  leg,
  address,
  onAddressChange,
  error,
  isLocating,
  onLocate,
  maximumDistance,
  pricePerKm,
  addressSource,
  showMapPicker,
  geolocationEnabled = true,
  autoFocus,
}: CheckoutDeliveryAddressFieldProps) => {
  const t = useTranslations("storefront.checkout");
  const fieldId = `fulfillment-${leg}-address`;
  const isOutbound = leg === "outbound";

  return (
    <div className="flex flex-col gap-m">
      <AddressInput
        source={addressSource}
        showMapPicker={showMapPicker}
        autoFocus={autoFocus}
        id={fieldId}
        name={fieldId}
        ariaInvalid={Boolean(error)}
        value={address.address}
        latitude={address.latitude}
        longitude={address.longitude}
        onChange={onAddressChange}
        placeholder={isOutbound ? t("outboundAddressPlaceholder") : t("returnAddressPlaceholder")}
      />

      <div className="flex flex-wrap items-center justify-between gap-m text-body-s">
        {geolocationEnabled && (
          <button
            type="button"
            onClick={() =>
              onLocate((found) =>
                onAddressChange(
                  found.address ?? `${found.latitude}, ${found.longitude}`,
                  found.latitude,
                  found.longitude,
                ),
              )
            }
            className="inline-flex items-center gap-xs font-medium underline underline-offset-4"
          >
            {isLocating ? (
              <Spinner aria-hidden className="size-3" />
            ) : (
              <Crosshair aria-hidden className="size-3" />
            )}
            {t("useMyLocation")}
          </button>
        )}

        {maximumDistance !== null ? (
          <span className="text-muted-foreground">
            {t("deliveryAreaSummary", { maxKm: maximumDistance, pricePerKm })}
          </span>
        ) : null}
      </div>

      {error ? <FieldError role="alert">{error}</FieldError> : null}
    </div>
  );
};

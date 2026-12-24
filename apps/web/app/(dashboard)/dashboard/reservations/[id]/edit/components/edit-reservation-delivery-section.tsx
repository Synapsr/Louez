"use client";

import { useId, useState } from "react";
import { MapPin, Store, Truck } from "lucide-react";
import { useTranslations } from "next-intl";

import type { DeliverySettings, LegMethod } from "@louez/types";
import {
  Alert,
  AlertDescription,
  Badge,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@louez/ui";
import { Field, FieldError, FieldLabel } from "@louez/ui/components/field";
import {
  RadioCard,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardIcon,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import { TriangleAlertIcon } from "@louez/ui/icons";
import { cn, formatCurrency, getDistanceUnit } from "@louez/utils";

import { useFormatDistance } from "@/hooks/use-format-distance";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { ReservationStoreLegsSummary } from "@/components/dashboard/reservation-store-legs-summary";
import { resolveStoreLegLocation } from "@/components/dashboard/util.reservation-store-legs";
import { AddressInput } from "@/components/ui/address-input";

import {
  ADDRESS_NOT_CHOSEN,
  type DeliveryLegAddress,
  type DeliveryLegState,
} from "../hooks/use-edit-reservation-delivery";
import type { ReservationLocationOption } from "../types";
import { ReadingSection } from "../../reservation-reading-sections";
import { EditReservationDeliveryPolicyAlert } from "./edit-reservation-delivery-policy-alert";

interface DeliveryLegCardProps {
  variant: "outbound" | "return";
  icon: React.ReactNode;
  leg: DeliveryLegState;
  /** The store's delivery as it is now: an edit prices the legs with it. */
  deliverySettings: Pick<DeliverySettings, "distanceUnit" | "maximumDistance">;
  storeAddress: string | null;
  locations: ReservationLocationOption[];
  /** The reservation's currency, every fee shown in it. */
  currency: string;
  isIncluded: boolean;
  onMethodChange: (method: LegMethod) => void;
  onLocationChange: (locationId: string | null) => void;
  onAddressChange: (address: DeliveryLegAddress) => void;
}

function DeliveryLegCard({
  variant,
  icon,
  leg,
  deliverySettings,
  storeAddress,
  locations,
  currency,
  isIncluded,
  onMethodChange,
  onLocationChange,
  onAddressChange,
}: DeliveryLegCardProps) {
  const t = useTranslations("dashboard.reservations.edit.delivery");
  const { intl: formatLocale } = useFormatLocale();
  const { formatDistance, formatMeasuredKm } = useFormatDistance(getDistanceUnit(deliverySettings));
  const isOutbound = variant === "outbound";
  const title = isOutbound ? t("outboundTitle") : t("returnTitle");
  const titleId = useId();
  const addressId = useId();
  const selectedLocation =
    locations.find((location) => location.id === leg.locationId) ?? locations[0] ?? null;
  const selectedLocationAddress = selectedLocation
    ? [
        selectedLocation.address,
        [selectedLocation.postalCode, selectedLocation.city].filter(Boolean).join(" "),
      ]
        .filter(Boolean)
        .join(", ")
    : storeAddress;

  return (
    <div className="space-y-l">
      <div className="flex items-center gap-m">
        {icon}
        <span id={titleId} className="text-body-m font-medium">
          {title}
        </span>
      </div>

      <RadioCardGroup
        density="card"
        columns={2}
        aria-labelledby={titleId}
        value={leg.method}
        onValueChange={(value) => onMethodChange(value as LegMethod)}
      >
        <RadioCard value="store">
          <RadioCardIcon>
            <Store />
          </RadioCardIcon>
          <RadioCardContent>
            <RadioCardTitle>{isOutbound ? t("storePickup") : t("storeReturn")}</RadioCardTitle>
            {selectedLocationAddress && (
              <RadioCardDescription className="truncate">
                {selectedLocationAddress}
              </RadioCardDescription>
            )}
          </RadioCardContent>
        </RadioCard>

        <RadioCard value="address">
          <RadioCardIcon>
            <MapPin />
          </RadioCardIcon>
          <RadioCardContent>
            <RadioCardTitle>
              {isOutbound ? t("deliverToAddress") : t("collectFromAddress")}
            </RadioCardTitle>
            {isIncluded ? (
              <RadioCardDescription className="text-success">{t("included")}</RadioCardDescription>
            ) : leg.fee > 0 ? (
              <RadioCardDescription>
                {formatCurrency(leg.fee, currency, formatLocale)}
              </RadioCardDescription>
            ) : null}
          </RadioCardContent>
        </RadioCard>
      </RadioCardGroup>

      {leg.method === "store" && locations.length > 1 && (
        <div className="space-y-m">
          <Label className="text-body-s">
            {isOutbound ? t("pickupLocation") : t("returnLocation")}
          </Label>
          <Select
            value={leg.locationId ?? "primary"}
            onValueChange={(value) => onLocationChange(value === "primary" ? null : value)}
          >
            {/* One line, the field's height: the name, then its address cut
                short. The chevron sits as far in as the pill's curve asks. */}
            <SelectTrigger
              className={cn(
                "h-10 w-full min-w-0 max-w-full items-center overflow-hidden",
                "ps-l pe-[calc(var(--space-l)+var(--space-xs))]",
                "text-left",
              )}
            >
              <SelectValue className="flex min-w-0 flex-1 items-baseline gap-s">
                <span className="max-w-[60%] shrink-0 truncate text-body-m font-medium">
                  {selectedLocation?.name ?? t("storeLocationFallback")}
                </span>
                {selectedLocationAddress && (
                  <span className="min-w-0 truncate text-body-s text-muted-foreground">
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
                    <span className="block max-w-full truncate text-body-m font-medium">
                      {location.name}
                    </span>
                    {locationAddress && (
                      <span className="block max-w-full truncate text-body-s text-muted-foreground">
                        {locationAddress}
                      </span>
                    )}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
      )}

      {leg.method === "address" && (
        <div className="space-y-m">
          <Field id={addressId} invalid={leg.error === ADDRESS_NOT_CHOSEN}>
            <FieldLabel className="text-body-s">{t("addressPlaceholder")}</FieldLabel>
            <AddressInput
              id={addressId}
              value={leg.address.address}
              latitude={leg.address.latitude}
              longitude={leg.address.longitude}
              onChange={(address, latitude, longitude) => {
                onAddressChange({
                  address,
                  city: leg.address.city,
                  postalCode: leg.address.postalCode,
                  country: leg.address.country,
                  latitude,
                  longitude,
                });
              }}
              placeholder={t("addressPlaceholder")}
              ariaInvalid={leg.error === ADDRESS_NOT_CHOSEN}
              showChoiceHint={leg.error !== ADDRESS_NOT_CHOSEN}
            />
            <FieldError role="alert" className="text-body-s">
              {leg.error
                ? leg.error === ADDRESS_NOT_CHOSEN
                  ? isOutbound
                    ? t("outboundAddressNotChosen")
                    : t("returnAddressNotChosen")
                  : t("tooFar", { distance: formatDistance(deliverySettings.maximumDistance ?? 0) })
                : null}
            </FieldError>
          </Field>

          {leg.distance !== null && !leg.error && (
            <div className="flex items-center justify-between text-body-s text-muted-foreground">
              <span>
                {t("distance")}: {formatMeasuredKm(leg.distance)}
              </span>
              {isIncluded ? (
                <Badge variant="success" size="xs">
                  {t("included")}
                </Badge>
              ) : leg.fee > 0 ? (
                <span>
                  {t("fee")}: {formatCurrency(leg.fee, currency, formatLocale)}
                </span>
              ) : (
                <Badge variant="success" size="xs">
                  {t("free")}
                </Badge>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface EditReservationDeliverySectionProps {
  outbound: DeliveryLegState & { fee: number };
  inbound: DeliveryLegState & { fee: number };
  totalFee: number;
  isDeliveryIncluded: boolean;
  deliveryMinimumWarning: string | null;
  /** Why the products refuse the legs as edited (`readEditDeliveryPolicy`); the edit cannot be saved. */
  deliveryPolicyError: string | null;
  /** The store's delivery as it is now: an edit prices the legs with it. */
  deliverySettings: Pick<DeliverySettings, "distanceUnit" | "maximumDistance">;
  storeAddress: string | null;
  locations: ReservationLocationOption[];
  /** The reservation's currency, every fee shown in it. */
  currency: string;
  onOutboundMethodChange: (method: LegMethod) => void;
  onInboundMethodChange: (method: LegMethod) => void;
  onOutboundLocationChange: (locationId: string | null) => void;
  onInboundLocationChange: (locationId: string | null) => void;
  onOutboundAddressChange: (address: DeliveryLegAddress) => void;
  onInboundAddressChange: (address: DeliveryLegAddress) => void;
}

export function EditReservationDeliverySection({
  outbound,
  inbound,
  totalFee,
  isDeliveryIncluded,
  deliveryMinimumWarning,
  deliveryPolicyError,
  deliverySettings,
  storeAddress,
  locations,
  currency,
  onOutboundMethodChange,
  onInboundMethodChange,
  onOutboundLocationChange,
  onInboundLocationChange,
  onOutboundAddressChange,
  onInboundAddressChange,
}: EditReservationDeliverySectionProps) {
  const t = useTranslations("dashboard.reservations.edit.delivery");
  const { intl: formatLocale } = useFormatLocale();
  const [isExpanded, setIsExpanded] = useState(false);

  const hasDeliveryLegs = outbound.method === "address" || inbound.method === "address";
  const isCollapsed = !isExpanded && !hasDeliveryLegs && !deliveryPolicyError;
  const policyError = <EditReservationDeliveryPolicyAlert message={deliveryPolicyError} />;

  if (isCollapsed) {
    return (
      <ReadingSection title={t("title")}>
        <ReservationStoreLegsSummary
          pickupLocation={resolveStoreLegLocation({
            locations,
            selectedLocationId: outbound.locationId,
            storeAddress,
            fallbackName: t("storeLocationFallback"),
          })}
          returnLocation={resolveStoreLegLocation({
            locations,
            selectedLocationId: inbound.locationId,
            storeAddress,
            fallbackName: t("storeLocationFallback"),
          })}
          onEdit={() => setIsExpanded(true)}
        />
      </ReadingSection>
    );
  }

  return (
    <ReadingSection title={t("title")}>
      <div className="space-y-xl sm:space-y-xxl">
        {policyError}

        {deliveryMinimumWarning && (
          <Alert variant="warning">
            <TriangleAlertIcon />
            <AlertDescription>{deliveryMinimumWarning}</AlertDescription>
          </Alert>
        )}

        <DeliveryLegCard
          variant="outbound"
          icon={<Truck className="h-4 w-4 text-muted-foreground" />}
          leg={outbound}
          deliverySettings={deliverySettings}
          storeAddress={storeAddress}
          locations={locations}
          currency={currency}
          isIncluded={isDeliveryIncluded}
          onMethodChange={onOutboundMethodChange}
          onLocationChange={onOutboundLocationChange}
          onAddressChange={onOutboundAddressChange}
        />

        <DeliveryLegCard
          variant="return"
          icon={<MapPin className="h-4 w-4 text-muted-foreground" />}
          leg={inbound}
          deliverySettings={deliverySettings}
          storeAddress={storeAddress}
          locations={locations}
          currency={currency}
          isIncluded={isDeliveryIncluded}
          onMethodChange={onInboundMethodChange}
          onLocationChange={onInboundLocationChange}
          onAddressChange={onInboundAddressChange}
        />

        {hasDeliveryLegs && !isDeliveryIncluded && totalFee > 0 && (
          <div className="flex items-center justify-between corner-m bg-muted px-l py-m">
            <span className="text-body-m font-medium">{t("totalFee")}</span>
            <span className="text-body-m font-heavy">
              {formatCurrency(totalFee, currency, formatLocale)}
            </span>
          </div>
        )}

        {hasDeliveryLegs && isDeliveryIncluded && (
          <div className="flex items-center justify-between corner-m bg-success/8 px-l py-m">
            <span className="text-body-m font-medium">{t("totalFee")}</span>
            <Badge variant="success" className="">
              {t("included")}
            </Badge>
          </div>
        )}
      </div>
    </ReadingSection>
  );
}

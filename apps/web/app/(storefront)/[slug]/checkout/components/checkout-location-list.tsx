"use client";

import { useTranslations } from "next-intl";

import {
  RadioCard,
  RadioCardAside,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import type { DistanceUnit } from "@louez/types";
import { cn } from "@louez/utils";

import { useFormatDistance } from "@/hooks/use-format-distance";

import type { CheckoutLocation } from "../util.checkout-locations";
import { fromLocationKey, toLocationKey } from "../util.checkout-locations";

interface CheckoutLocationListProps {
  leg: "outbound" | "return";
  distanceUnit: DistanceUnit;
  locations: CheckoutLocation[];
  selectedLocationId: string | null;
  onLocationChange: (locationId: string | null) => void;
}

/**
 * The store's pickup points, nearest first once the customer has shared their
 * position. Each row leads with the number of its pin on the map.
 */
export const CheckoutLocationList = ({
  leg,
  distanceUnit,
  locations,
  selectedLocationId,
  onLocationChange,
}: CheckoutLocationListProps) => {
  const t = useTranslations("storefront.checkout");
  const { formatMeasuredKm } = useFormatDistance(distanceUnit);
  const selectedKey = toLocationKey(selectedLocationId);

  return (
    <RadioCardGroup
      density="row"
      name={`fulfillment-${leg}-location`}
      aria-label={leg === "outbound" ? t("pickupAtLocation") : t("returnAtLocation")}
      value={selectedKey}
      onValueChange={(value) => onLocationChange(fromLocationKey(String(value)))}
    >
      {locations.map((location) => {
        const isSelected = location.key === selectedKey;

        return (
          <RadioCard
            key={location.key}
            value={location.key}
            // The radio closes the row, after the distance, as before.
            className="gap-l *:data-[slot=radio-card-indicator]:order-last"
          >
            <span
              aria-hidden
              className={cn(
                "flex size-6 shrink-0 items-center justify-center",
                "corner-m edge-s",
                "text-body-s font-heavy tabular-nums",
                isSelected
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground",
              )}
            >
              {location.number}
            </span>

            <RadioCardContent className="gap-zero">
              <RadioCardTitle className="truncate font-medium">{location.name}</RadioCardTitle>
              {location.fullAddress ? (
                <RadioCardDescription className="truncate text-body-s">
                  {location.fullAddress}
                </RadioCardDescription>
              ) : null}
            </RadioCardContent>

            {location.distanceKm !== null ? (
              <RadioCardAside className="text-body-s font-regular text-muted-foreground">
                {formatMeasuredKm(location.distanceKm, 1)}
              </RadioCardAside>
            ) : null}
          </RadioCard>
        );
      })}
    </RadioCardGroup>
  );
};

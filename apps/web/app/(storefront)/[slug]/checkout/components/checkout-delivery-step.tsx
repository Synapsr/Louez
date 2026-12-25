"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { ArrowRight, ChevronLeft } from "lucide-react";
import { useTranslations } from "next-intl";

import type { DeliverySettings } from "@louez/types";
import { Button, StepContent } from "@louez/ui";
import { distanceToKm, getDistanceUnit } from "@louez/utils";

import { withForm } from "@/hooks/form/form";
import { useFormatDistance } from "@/hooks/use-format-distance";
import { useFormatMoney } from "@/hooks/use-format-money";
import { useMyLocation } from "@/hooks/use-my-location";
import { SectionHeader } from "@/components/storefront/ui/section-header";
import type { AddressInputSource } from "@/components/ui/address-input";
import { deliveryPriceLabel } from "@/lib/storefront/util.delivery-price-label";

import type { useCheckoutDelivery } from "../hooks/use-checkout-delivery";
import { buildLegMapView } from "../util.checkout-fulfillment-map";
import { buildCheckoutLocations, fromLocationKey, toLocationKey } from "../util.checkout-locations";
import { checkoutFormOptions, checkoutStepProps } from "../validator.checkout";
import { CheckoutFulfillmentLeg } from "./checkout-fulfillment-leg";
import { CheckoutFulfillmentMapPanel } from "./checkout-fulfillment-map-panel";
import { CheckoutReturnScope, type ReturnScope } from "./checkout-return-scope";
import { CheckoutStepActions } from "./checkout-step-actions";
import { CheckoutDeliveryLegSummary } from "./checkout-delivery-leg-summary";

type CheckoutDeliveryState = ReturnType<typeof useCheckoutDelivery>;
type Leg = "outbound" | "return";

interface CheckoutDeliveryStepProps {
  deliverySettings: DeliverySettings;
  delivery: CheckoutDeliveryState;
  storeAddress?: string | null;
  storeName?: string;
  storeLatitude?: number | null;
  storeLongitude?: number | null;
  /** Called when a leg switches to an address so it can start from the customer's. */
  onUseCustomerAddress: (leg: Leg) => void;
  onBack: () => void;
  onContinue: () => void;
  /** Direction the step flow moved in, for the entrance animation. */
  stepDirection: "forward" | "backward";
  showMap?: boolean;
  geolocationEnabled?: boolean;
  addressSource?: AddressInputSource;
  autoFocus?: boolean;
}

export const CheckoutDeliveryStep = withForm({
  ...checkoutFormOptions,
  props: checkoutStepProps<CheckoutDeliveryStepProps>(),
  render: ({
    deliverySettings,
    delivery,
    storeAddress,
    storeName,
    storeLatitude,
    storeLongitude,
    onUseCustomerAddress,
    onBack,
    onContinue,
    stepDirection,
    showMap = true,
    geolocationEnabled = true,
    addressSource,
    autoFocus = true,
  }) => {
    const t = useTranslations("storefront.checkout");
    const formatMoney = useFormatMoney();
    const distanceUnit = getDistanceUnit(deliverySettings);
    const { unitLabel, formatDistance, formatMeasuredKm } = useFormatDistance(distanceUnit);
    const { position, isLocating, permission, locate } = useMyLocation();

    // The map belongs to whichever leg is being edited. Both panels stay
    // mounted, so moving between legs hides one and reveals the other rather
    // than tearing the map down and rebuilding it.
    const [activeLeg, setActiveLeg] = useState<Leg>("outbound");
    const [isMapExpanded, setIsMapExpanded] = useState(false);

    // Asking on arrival costs one tap and lets the list open nearest-first.
    const hasAskedForLocationRef = useRef(false);
    useEffect(() => {
      if (!geolocationEnabled || hasAskedForLocationRef.current) return;
      hasAskedForLocationRef.current = true;
      locate();
    }, [geolocationEnabled, locate]);

    // Without a method to pick, nothing else would carry over the address the
    // customer already gave. It may still be resolving, so keep trying until
    // the leg holds an address; after that, clearing the field stays cleared.
    const hasPrefilledForcedAddressRef = useRef(false);
    useEffect(() => {
      if (!delivery.isDeliveryForced || hasPrefilledForcedAddressRef.current) return;
      if (delivery.outboundAddress.address) {
        hasPrefilledForcedAddressRef.current = true;
        return;
      }
      onUseCustomerAddress("outbound");
    }, [delivery.isDeliveryForced, delivery.outboundAddress.address, onUseCustomerAddress]);

    const storeLabel = storeName ?? t("storeLocationFallback");

    const locations = useMemo(
      () =>
        buildCheckoutLocations(
          delivery.locations.length > 0
            ? delivery.locations
            : [
                {
                  id: null,
                  name: storeLabel,
                  address: storeAddress ?? null,
                  city: null,
                  postalCode: null,
                  country: null,
                  latitude: storeLatitude ?? null,
                  longitude: storeLongitude ?? null,
                },
              ],
          position,
        ),
      [delivery.locations, position, storeAddress, storeLabel, storeLatitude, storeLongitude],
    );

    const origin =
      storeLatitude != null && storeLongitude != null
        ? { latitude: storeLatitude, longitude: storeLongitude }
        : null;

    const isSplit = !delivery.isReturnSameAsPickup;
    const hasAnyDelivery =
      delivery.outboundMethod === "address" || delivery.returnMethod === "address";
    const priceBeforeAddress = {
      label: delivery.deliveryPrice
        ? deliveryPriceLabel(delivery.deliveryPrice, {
            t,
            formatMoney,
            formatDistance,
            unitLabel,
          })
        : "",
      isFree:
        delivery.deliveryPrice?.kind === "included" || delivery.deliveryPrice?.kind === "free",
    };

    const returnScope: ReturnScope = delivery.isReturnSameAsPickup
      ? "same"
      : delivery.returnMethod === "address"
        ? "address"
        : "location";

    const handleReturnScopeChange = (scope: ReturnScope) => {
      if (scope === "same") {
        delivery.handleReturnSameAsPickupChange(true);
        setActiveLeg("outbound");
        return;
      }

      delivery.handleReturnSameAsPickupChange(false);
      delivery.handleReturnMethodChange(scope === "address" ? "address" : "store");
      if (scope === "address") onUseCustomerAddress("return");
      setActiveLeg("return");
    };

    /** Spells out where "same place" actually sends the equipment back to. */
    const pickupLocationName = locations.find(
      (location) => location.key === toLocationKey(delivery.pickupLocationId),
    )?.name;
    const sameAsPickupSummary =
      delivery.outboundMethod === "address"
        ? delivery.outboundAddress.address
          ? t("returnSameAddressSummary", { address: delivery.outboundAddress.address })
          : null
        : pickupLocationName
          ? t("returnSameLocationSummary", { place: pickupLocationName })
          : null;

    /** A leg's distance and price, once its address is known. */
    const measuredLeg = (leg: Leg) => {
      const { method, distance, fee, error, isCalculating } =
        leg === "outbound"
          ? {
              method: delivery.outboundMethod,
              distance: delivery.outboundDistance,
              fee: delivery.outboundFee,
              error: delivery.outboundError,
              isCalculating: delivery.outboundIsCalculating,
            }
          : {
              method: delivery.returnMethod,
              distance: delivery.returnDistance,
              fee: delivery.returnFee,
              error: delivery.returnError,
              isCalculating: delivery.returnIsCalculating,
            };
      if (method !== "address" || distance === null || error || isCalculating) return null;
      return {
        distance,
        label: delivery.isDeliveryIncluded
          ? t("included")
          : fee === 0
            ? t("free")
            : formatMoney(fee),
        isFree: fee === 0,
      };
    };

    const legSummary = (leg: Leg) => {
      const measured = measuredLeg(leg);
      return measured && `${formatMeasuredKm(measured.distance)} · ${measured.label}`;
    };

    /** What an address option costs: its own price once known, what is said before otherwise. */
    const addressPrice = (leg: Leg | null) => {
      if (
        !delivery.isDeliveryAmountEligible &&
        deliverySettings.minimumOrderAmountForDelivery != null
      ) {
        return {
          label: t("deliveryAvailableFrom", {
            amount: formatMoney(deliverySettings.minimumOrderAmountForDelivery),
          }),
          isFree: false,
        };
      }
      return (leg && measuredLeg(leg)) ?? priceBeforeAddress;
    };

    const renderMapPanel = (leg: Leg) => {
      if (!showMap) {
        return (
          <div className="flex">
            <CheckoutDeliveryLegSummary summary={legSummary(leg)} />
          </div>
        );
      }
      const isOutbound = leg === "outbound";
      const onLocationChange = isOutbound
        ? delivery.handlePickupLocationChange
        : delivery.handleReturnLocationChange;

      const view = buildLegMapView({
        method: isOutbound ? delivery.outboundMethod : delivery.returnMethod,
        locations,
        selectedLocationId: isOutbound ? delivery.pickupLocationId : delivery.returnLocationId,
        address: isOutbound ? delivery.outboundAddress : delivery.returnAddress,
        origin,
        originLabel: storeLabel,
        customerPosition: position,
        customerLabel: t("yourPosition"),
        maximumDistanceKm:
          deliverySettings.maximumDistance === null
            ? null
            : distanceToKm(deliverySettings.maximumDistance, distanceUnit),
      });

      return (
        <CheckoutFulfillmentMapPanel
          pins={view.pins}
          selectedId={view.selectedId}
          onSelect={(id) => onLocationChange(fromLocationKey(id))}
          radius={view.radius}
          link={view.link}
          directionsHref={view.directionsHref}
          summary={legSummary(leg)}
          isExpanded={isMapExpanded}
          onExpandedChange={setIsMapExpanded}
          isHidden={isSplit ? activeLeg !== leg : leg !== "outbound"}
        />
      );
    };

    const sharedLegProps = {
      addressSource,
      showMapPicker: showMap,
      geolocationEnabled,
      autoFocus,
      locations,
      permission,
      isLocating,
      isLocated: position !== null,
      onLocate: locate,
      isAddressDeliveryEnabled: delivery.isAddressDeliveryEnabled,
      isAddressDeliveryAvailable: delivery.isDeliveryAmountEligible,
      distanceUnit,
      deliveryArea:
        deliverySettings.maximumDistance === null
          ? null
          : t("deliveryAreaSummary", {
              distance: formatDistance(deliverySettings.maximumDistance),
              price: priceBeforeAddress.label,
            }),
    };

    return (
      <>
        <StepContent className="flex flex-col gap-xxl" direction={stepDirection}>
          <SectionHeader title={t("fulfillmentTitle")} level="h2" className="mb-zero sm:mb-zero" />

          <section
            data-checkout-leg="outbound"
            className="flex flex-col gap-l"
            onFocusCapture={() => setActiveLeg("outbound")}
            onPointerDownCapture={() => setActiveLeg("outbound")}
          >
            <h3 className="text-body-m font-heavy">{t("outboundTitle")}</h3>

            {delivery.isDeliveryForced ? (
              <p className="text-body-m text-muted-foreground">
                {delivery.isDeliveryIncluded
                  ? t("deliveryIncludedDescription")
                  : t("deliveryRequiredDescription")}
              </p>
            ) : delivery.pickupOnlyProducts.length > 0 ? (
              <p className="text-sm text-muted-foreground">
                {t("pickupRequiredDescription", {
                  products: delivery.pickupOnlyProducts.map((product) => product.name).join(", "),
                })}
              </p>
            ) : null}

            <CheckoutFulfillmentLeg
              {...sharedLegProps}
              leg="outbound"
              addressPrice={addressPrice("outbound")}
              showMethodChoice={!delivery.isDeliveryForced}
              method={delivery.outboundMethod}
              onMethodChange={(method) => {
                delivery.handleOutboundMethodChange(method);
                if (method === "address") onUseCustomerAddress("outbound");
              }}
              selectedLocationId={delivery.pickupLocationId}
              onLocationChange={delivery.handlePickupLocationChange}
              address={delivery.outboundAddress}
              onAddressChange={delivery.handleOutboundAddressChange}
              error={delivery.outboundError}
            >
              {renderMapPanel("outbound")}
            </CheckoutFulfillmentLeg>
          </section>

          <section
            data-checkout-leg="return"
            className="flex flex-col gap-l edge-t-s pt-xl"
            onFocusCapture={() => setActiveLeg("return")}
            onPointerDownCapture={() => setActiveLeg("return")}
          >
            <h3 className="text-body-m font-heavy">{t("returnTitle")}</h3>

            <CheckoutReturnScope
              scope={returnScope}
              onScopeChange={handleReturnScopeChange}
              isAddressDeliveryEnabled={delivery.isAddressDeliveryEnabled}
              isAddressDeliveryAvailable={delivery.isDeliveryAmountEligible}
              isLocationReturnAvailable={!delivery.isDeliveryForced}
              // The way back from the same place is as long as the way there.
              samePlacePrice={
                delivery.outboundMethod === "address"
                  ? addressPrice("outbound")
                  : { label: t("free"), isFree: true }
              }
              addressPrice={addressPrice(returnScope === "address" ? "return" : null)}
              sameAsPickupSummary={sameAsPickupSummary}
            />

            {isSplit ? (
              <CheckoutFulfillmentLeg
                {...sharedLegProps}
                leg="return"
                addressPrice={addressPrice("return")}
                showMethodChoice={false}
                method={delivery.returnMethod}
                onMethodChange={delivery.handleReturnMethodChange}
                selectedLocationId={delivery.returnLocationId}
                onLocationChange={delivery.handleReturnLocationChange}
                address={delivery.returnAddress}
                onAddressChange={delivery.handleReturnAddressChange}
                error={delivery.returnError}
              >
                {renderMapPanel("return")}
              </CheckoutFulfillmentLeg>
            ) : null}
          </section>

          {hasAnyDelivery && !delivery.isDeliveryIncluded && (
            <div className="flex items-center justify-between edge-t-s pt-xl text-body-l font-medium">
              <span>{t("totalDeliveryFee")}</span>
              <span
                className={
                  delivery.isFeeKnown && delivery.totalFee === 0 ? "text-success" : "tabular-nums"
                }
              >
                {!delivery.isFeeKnown
                  ? "—"
                  : delivery.totalFee === 0
                    ? t("free")
                    : formatMoney(delivery.totalFee)}
              </span>
            </div>
          )}
        </StepContent>

        <CheckoutStepActions>
          <Button type="button" variant="outline" size="lg" onClick={onBack} touch="lg">
            <ChevronLeft data-slot="icon" />
            {t("back")}
          </Button>
          <Button
            type="button"
            size="lg"
            onClick={onContinue}
            disabled={!delivery.canContinue}
            touch="lg"
            className="flex-1 lg:flex-none"
          >
            {t("continue")}
            <ArrowRight data-slot="icon" />
          </Button>
        </CheckoutStepActions>
      </>
    );
  },
});

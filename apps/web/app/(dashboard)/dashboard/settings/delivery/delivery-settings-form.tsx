"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { z } from "zod";
import Link from "next/link";
import { toastManager } from "@louez/ui";
import { MapPinIcon, WarningIcon } from "@louez/ui/icons";
import { useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";

import { Button } from "@louez/ui";
import { Input } from "@louez/ui";
import { Alert, AlertDescription } from "@louez/ui";
import { Badge } from "@louez/ui";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  Drawer,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
} from "@louez/ui";
import { Label } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { Slider } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { AddressInput } from "@/components/ui/address-input";
import { DeliveryTestMap } from "@/components/dashboard/delivery-test-map";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import { calculateDistanceFee, calculateHaversineDistance } from "@/lib/utils/geo";
import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import {
  convertDistanceTerms,
  DISTANCE_TERMS_LIMITS,
  distanceInUnit,
  formatCurrency,
  formatDistanceUnit,
  getDistanceUnit,
  getPricePerDistanceUnit,
  toDistanceRate,
  type DistanceTerms,
} from "@louez/utils";
import {
  DISTANCE_UNITS,
  type DeliverySettings,
  type DistanceUnit,
  type StoreSettings,
} from "@louez/types";
import { useAppForm } from "@/hooks/form/form";
import { useUnsavedChanges } from "@/hooks/form/use-unsaved-changes";
import { getFieldError } from "@/hooks/form/form-context";
import { RootError } from "@/components/form/root-error";
import { useFormatDistance } from "@/hooks/use-format-distance";
import { useFormatLocale } from "@/hooks/use-format-locale";

const DELIVERY_MODES = ["optional", "required", "included"] as const;
const { pricePerDistanceUnit: PRICE_LIMITS, maximumDistance: DISTANCE_LIMITS } =
  DISTANCE_TERMS_LIMITS;

const createDeliverySettingsSchema = (
  t: (key: string, params?: Record<string, string | number | Date>) => string,
) =>
  z.object({
    enabled: z.boolean(),
    multiLocationEnabled: z.boolean(),
    perProductDeliveryModeEnabled: z.boolean(),
    mode: z.enum(DELIVERY_MODES),
    distanceUnit: z.enum(DISTANCE_UNITS),
    pricePerDistanceUnit: z
      .number()
      .min(0, t("minValue", { min: 0 }))
      .max(PRICE_LIMITS.max, t("maxValue", { max: PRICE_LIMITS.max })),
    minimumFee: z
      .number()
      .min(0, t("minValue", { min: 0 }))
      .max(1000, t("maxValue", { max: 1000 })),
    maximumDistance: z
      .number()
      .min(DISTANCE_LIMITS.min, t("minValue", { min: DISTANCE_LIMITS.min }))
      .max(DISTANCE_LIMITS.max, t("maxValue", { max: DISTANCE_LIMITS.max }))
      .nullable(),
    freeDeliveryThreshold: z
      .number()
      .min(0, t("minValue", { min: 0 }))
      .max(100000, t("maxValue", { max: 100000 }))
      .nullable(),
    minimumOrderAmountForDelivery: z
      .number()
      .min(0, t("minValue", { min: 0 }))
      .max(100000, t("maxValue", { max: 100000 }))
      .nullable(),
  });

interface Store {
  id: string;
  name: string;
  address: string | null;
  settings: StoreSettings | null;
  latitude: string | null;
  longitude: string | null;
}

interface StoreLocation {
  id: string;
  name: string;
  address: string;
  city: string | null;
  postalCode: string | null;
  country: string | null;
  latitude: string | null;
  longitude: string | null;
  isActive: boolean;
}

const isSameTerms = (a: DistanceTerms, b: DistanceTerms) =>
  a.distanceUnit === b.distanceUnit &&
  a.pricePerDistanceUnit === b.pricePerDistanceUnit &&
  a.maximumDistance === b.maximumDistance;

interface DeliverySettingsFormProps {
  store: Store;
  hasCoordinates: boolean;
  locations: StoreLocation[];
  /** Allows local edits while disabling persistence and location management. */
  readOnly?: boolean;
  /** Disable when address search and map services are unavailable. */
  addressTestingEnabled?: boolean;
}

export const DeliverySettingsForm = ({
  store,
  hasCoordinates,
  locations,
  readOnly = false,
  addressTestingEnabled = true,
}: DeliverySettingsFormProps) => {
  const { intl: formatLocale } = useFormatLocale();
  const router = useRouter();
  const updateDelivery = useMutation(orpc.dashboard.settings.updateDelivery.mutationOptions());
  const createLocation = useMutation(orpc.dashboard.settings.createLocation.mutationOptions());
  const updateLocation = useMutation(orpc.dashboard.settings.updateLocation.mutationOptions());
  const setLocationActive = useMutation(
    orpc.dashboard.settings.setLocationActive.mutationOptions(),
  );
  const isPending =
    updateDelivery.isPending ||
    createLocation.isPending ||
    updateLocation.isPending ||
    setLocationActive.isPending;
  const t = useTranslations("dashboard.settings.delivery");
  const tErrors = useTranslations("errors");
  const currency = store.settings?.currency || "EUR";
  const tValidation = useTranslations("validation");
  const tCommon = useTranslations("common");
  const fieldId = useId();
  // The side panels come in from the right, inset from the screen's edges; on
  // a phone, from the bottom.
  const isMobile = useIsMobile();

  const deliverySettingsSchema = createDeliverySettingsSchema(tValidation);

  const currentDelivery: DeliverySettings = store.settings?.delivery || {
    enabled: false,
    mode: "optional",
    ...toDistanceRate("km", 1.5),
    minimumFee: 10,
    maximumDistance: null,
    freeDeliveryThreshold: null,
    minimumOrderAmountForDelivery: null,
  };

  const [rootError, setRootError] = useState<string | null>(null);
  const form = useAppForm({
    defaultValues: {
      enabled: currentDelivery.enabled,
      multiLocationEnabled: currentDelivery.multiLocationEnabled ?? false,
      perProductDeliveryModeEnabled: currentDelivery.perProductDeliveryModeEnabled ?? false,
      mode: currentDelivery.mode || "optional",
      distanceUnit: getDistanceUnit(currentDelivery),
      pricePerDistanceUnit: getPricePerDistanceUnit(currentDelivery),
      minimumFee: currentDelivery.minimumFee,
      maximumDistance: currentDelivery.maximumDistance,
      freeDeliveryThreshold: currentDelivery.freeDeliveryThreshold,
      minimumOrderAmountForDelivery: currentDelivery.minimumOrderAmountForDelivery ?? null,
    },
    validators: { onSubmit: deliverySettingsSchema },
    onSubmit: async ({ value }) => {
      if (readOnly) return;
      setRootError(null);
      // Sent only once switched in this edit (its field marked dirty until the
      // form resets after a save): a save of other fields keeps what the store
      // holds then, though another member changed it and the page refreshed.
      const switchesProductModes = Boolean(
        form.getFieldMeta("perProductDeliveryModeEnabled")?.isDirty,
      );
      try {
        await updateDelivery.mutateAsync({
          enabled: value.enabled,
          multiLocationEnabled: value.multiLocationEnabled,
          ...(switchesProductModes
            ? { perProductDeliveryModeEnabled: value.perProductDeliveryModeEnabled }
            : {}),
          mode: value.mode,
          distanceUnit: value.distanceUnit,
          pricePerDistanceUnit: String(value.pricePerDistanceUnit),
          minimumFee: String(value.minimumFee),
          maximumDistance: value.maximumDistance,
          freeDeliveryThreshold:
            value.freeDeliveryThreshold === null ? null : String(value.freeDeliveryThreshold),
          minimumOrderAmountForDelivery:
            value.minimumOrderAmountForDelivery === null
              ? null
              : String(value.minimumOrderAmountForDelivery),
        });
      } catch (error) {
        const key = apiErrorKey(error);
        if (key === "storeCoordinatesNotConfigured") {
          toastManager.add({ title: t("noCoordinatesError"), type: "error" });
        } else {
          setRootError(key && tErrors.has(key) ? tErrors(key) : tErrors("generic"));
        }
        return;
      }
      toastManager.add({ title: t("saved"), type: "success" });
      form.options.defaultValues = value;
      form.reset();
      router.refresh();
    },
  });

  const { isDirty, changeCount } = useUnsavedChanges(form);

  const isEnabled = useStore(form.store, (s) => s.values.enabled);
  const multiLocationEnabled = useStore(form.store, (s) => s.values.multiLocationEnabled);
  const perProductDeliveryModeEnabled = useStore(
    form.store,
    (s) => s.values.perProductDeliveryModeEnabled,
  );
  // Turned off from the saved settings: the modes products keep stop applying.
  const turnsOffProductModes =
    Boolean(currentDelivery.perProductDeliveryModeEnabled) && !perProductDeliveryModeEnabled;
  const mode = useStore(form.store, (s) => s.values.mode);
  const distanceUnit = useStore(form.store, (s) => s.values.distanceUnit);
  const { unitLabel, formatDistance, formatMeasuredKm } = useFormatDistance(distanceUnit);
  const pricePerDistanceUnit = useStore(form.store, (s) => s.values.pricePerDistanceUnit);
  const minimumFee = useStore(form.store, (s) => s.values.minimumFee);
  const maximumDistance = useStore(form.store, (s) => s.values.maximumDistance);
  const freeDeliveryThreshold = useStore(form.store, (s) => s.values.freeDeliveryThreshold);
  const minimumOrderAmountForDelivery = useStore(
    form.store,
    (s) => s.values.minimumOrderAmountForDelivery,
  );

  // Pricing is only relevant when mode is not 'included'
  const showPricing = mode !== "included";

  // Simulator state
  const [simDistance, setSimDistance] = useState(10);
  const [simOrderTotal, setSimOrderTotal] = useState(100);
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(false);
  const [testAddress, setTestAddress] = useState("");
  const [testLatitude, setTestLatitude] = useState<number | null>(null);
  const [testLongitude, setTestLongitude] = useState<number | null>(null);
  const [testDistanceKm, setTestDistanceKm] = useState<number | null>(null);
  const [locationFormOpen, setLocationFormOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<StoreLocation | null>(null);
  const [locationName, setLocationName] = useState("");
  const [locationAddress, setLocationAddress] = useState("");
  const [locationLatitude, setLocationLatitude] = useState<number | null>(null);
  const [locationLongitude, setLocationLongitude] = useState<number | null>(null);

  // Store coordinates for distance calculation
  const storeLatitude = store.latitude ? parseFloat(store.latitude) : null;
  const storeLongitude = store.longitude ? parseFloat(store.longitude) : null;

  // The fee of a leg, decided in the order the checkout decides it: the
  // distance, the smallest order, free delivery, then the rate.
  const getSimulatedFee = () => {
    if (maximumDistance !== null && simDistance > maximumDistance) {
      return { fee: 0, isFree: false, reason: "tooFar" as const };
    }

    if (
      mode === "optional" &&
      minimumOrderAmountForDelivery &&
      simOrderTotal < minimumOrderAmountForDelivery
    ) {
      return { fee: 0, isFree: false, reason: "minimumOrder" as const };
    }

    // Check if free delivery applies
    if (freeDeliveryThreshold && simOrderTotal >= freeDeliveryThreshold) {
      return { fee: 0, isFree: true, reason: "threshold" as const };
    }

    const fee = calculateDistanceFee(simDistance, {
      ...toDistanceRate(distanceUnit, pricePerDistanceUnit),
      minimumFee,
    });

    return { fee, isFree: false, reason: "calculated" as const };
  };

  const simResult = getSimulatedFee();

  // Handle address selection for testing
  const handleTestAddressChange = (
    address: string,
    latitude: number | null,
    longitude: number | null,
  ) => {
    setTestAddress(address);
    setTestLatitude(latitude);
    setTestLongitude(longitude);

    if (
      latitude !== null &&
      longitude !== null &&
      storeLatitude !== null &&
      storeLongitude !== null
    ) {
      const distance = calculateHaversineDistance(
        storeLatitude,
        storeLongitude,
        latitude,
        longitude,
      );
      setTestDistanceKm(distance);
      // The simulator takes the measured distance at once.
      setSimDistance(distanceInUnit(distance, distanceUnit));
    } else {
      setTestDistanceKm(null);
    }
  };

  // Another unit converts the price and the maximum distance on screen, for
  // the store to adjust before it saves. Going back without touching them
  // gives back what it had typed, not a figure rounded twice.
  const [lastSwitch, setLastSwitch] = useState<{
    typed: DistanceTerms;
    converted: DistanceTerms;
  } | null>(null);
  const handleDistanceUnitChange = (unit: DistanceUnit) => {
    if (unit === distanceUnit) return;
    const typed: DistanceTerms = { distanceUnit, pricePerDistanceUnit, maximumDistance };
    const converted =
      lastSwitch && isSameTerms(lastSwitch.converted, typed)
        ? lastSwitch.typed
        : convertDistanceTerms(typed, unit);
    setLastSwitch({ typed, converted });
    form.setFieldValue("distanceUnit", converted.distanceUnit);
    form.setFieldValue("pricePerDistanceUnit", converted.pricePerDistanceUnit);
    form.setFieldValue("maximumDistance", converted.maximumDistance);
    if (testDistanceKm !== null) setSimDistance(distanceInUnit(testDistanceKm, unit));
  };

  const openLocationForm = (location?: StoreLocation) => {
    if (readOnly) return;
    setEditingLocation(location ?? null);
    setLocationName(location?.name ?? "");
    setLocationAddress(location?.address ?? "");
    setLocationLatitude(location?.latitude ? parseFloat(location.latitude) : null);
    setLocationLongitude(location?.longitude ? parseFloat(location.longitude) : null);
    setLocationFormOpen(true);
  };

  const handleLocationAddressChange = (
    address: string,
    latitude: number | null,
    longitude: number | null,
  ) => {
    setLocationAddress(address);
    setLocationLatitude(latitude);
    setLocationLongitude(longitude);
  };

  const handleSaveLocation = async () => {
    if (readOnly) return;
    const fields = {
      name: locationName,
      address: locationAddress,
      latitude: locationLatitude,
      longitude: locationLongitude,
    };
    try {
      if (editingLocation) await updateLocation.mutateAsync({ id: editingLocation.id, ...fields });
      else await createLocation.mutateAsync(fields);
    } catch (error) {
      const key = apiErrorKey(error);
      toastManager.add({
        title: key === "locationLimitReached" ? tErrors(key) : t("locationsSaveError"),
        type: "error",
      });
      return;
    }
    toastManager.add({ title: t("locationsSaved"), type: "success" });
    setLocationFormOpen(false);
    router.refresh();
  };

  const handleToggleLocationActive = async (location: StoreLocation) => {
    if (readOnly) return;
    try {
      await setLocationActive.mutateAsync({ id: location.id, isActive: !location.isActive });
    } catch {
      toastManager.add({ title: t("locationsSaveError"), type: "error" });
      return;
    }
    router.refresh();
  };

  const fieldError = (errors: unknown[]) =>
    errors.length > 0 ? <FieldError>{getFieldError(errors[0])}</FieldError> : null;

  // "(optionnel)" after the label: these limits do nothing while left empty.
  const optionalLabel = (label: string) => (
    <>
      {label}{" "}
      <span className="text-muted-foreground text-body-s font-regular">
        ({tCommon("optional")})
      </span>
    </>
  );

  // What the customer pays, per trip, with the rates as typed: the distance
  // and the order amount to play with, and a real address to measure.
  const simulator = (
    <div data-demo-target="delivery-simulator" className="space-y-xl">
      <div data-demo-target="delivery-simulator-result" className="space-y-xs">
        <p className="text-muted-foreground text-body-s font-medium">{t("simulator.result")}</p>
        {simResult.reason === "tooFar" || simResult.reason === "minimumOrder" ? (
          <p className="text-destructive text-body-xl font-heavy">{t("simulator.notAvailable")}</p>
        ) : simResult.isFree ? (
          <p className="text-success text-body-xl font-heavy">{t("simulator.free")}</p>
        ) : (
          <p className="text-display-xxs font-heavy tabular-nums">
            {formatCurrency(simResult.fee, currency, formatLocale)}
          </p>
        )}
        <p className="text-muted-foreground text-body-s tabular-nums">
          {simResult.reason === "tooFar" && maximumDistance
            ? t("simulator.tooFar", { distance: formatDistance(maximumDistance) })
            : simResult.reason === "minimumOrder" && minimumOrderAmountForDelivery
              ? t("simulator.minimumOrderNotMet", {
                  amount: formatCurrency(minimumOrderAmountForDelivery, currency, formatLocale),
                })
              : simResult.reason === "threshold"
                ? t("simulator.freeDeliveryApplied")
                : simResult.fee === minimumFee
                  ? t("simulator.minimumApplied")
                  : `${formatDistance(simDistance)} × ${formatCurrency(pricePerDistanceUnit, currency, formatLocale)}/${unitLabel}`}
        </p>
      </div>

      <div className="space-y-m">
        <div className="flex items-center justify-between gap-l">
          <Label id={`${fieldId}-sim-distance`} className="text-body-s">
            {t("simulator.distance")}
          </Label>
          <span className="text-body-s font-medium tabular-nums">
            {formatDistance(simDistance)}
          </span>
        </div>
        <Slider
          data-demo-target="delivery-distance"
          aria-labelledby={`${fieldId}-sim-distance`}
          value={[simDistance]}
          onValueChange={(value) => setSimDistance(Array.isArray(value) ? value[0] : value)}
          min={0}
          max={maximumDistance || 100}
          step={1}
          className="w-full"
        />
      </div>

      {/* Order total, when a threshold depends on it */}
      {(freeDeliveryThreshold || (minimumOrderAmountForDelivery && mode === "optional")) && (
        <div className="space-y-m">
          <div className="flex items-center justify-between gap-l">
            <Label id={`${fieldId}-sim-order`} className="text-body-s">
              {t("simulator.orderTotal")}
            </Label>
            <span className="text-body-s font-medium tabular-nums">
              {formatCurrency(simOrderTotal, currency, formatLocale)}
            </span>
          </div>
          <Slider
            data-demo-target="delivery-order-total"
            aria-labelledby={`${fieldId}-sim-order`}
            value={[simOrderTotal]}
            onValueChange={(value) => setSimOrderTotal(Array.isArray(value) ? value[0] : value)}
            min={0}
            max={Math.max(
              (freeDeliveryThreshold ?? 0) * 1.5,
              (minimumOrderAmountForDelivery ?? 0) * 1.5,
              500,
            )}
            step={10}
            className="w-full"
          />
          <div className="flex flex-wrap gap-s">
            {minimumOrderAmountForDelivery && mode === "optional" && (
              <Badge variant="secondary">
                {t("simulator.availableAbove", {
                  amount: formatCurrency(minimumOrderAmountForDelivery, currency, formatLocale),
                })}
              </Badge>
            )}
            {freeDeliveryThreshold && (
              <Badge variant="secondary">
                {t("simulator.freeAbove", {
                  amount: formatCurrency(freeDeliveryThreshold, currency, formatLocale),
                })}
              </Badge>
            )}
          </div>
        </div>
      )}

      {hasCoordinates && addressTestingEnabled && (
        <div className="space-y-m">
          <div className="space-y-xxs">
            <Label htmlFor={`${fieldId}-test-address`}>{t("simulator.testAddressTitle")}</Label>
            <p className="text-muted-foreground text-body-s">
              {t("simulator.testAddressDescription")}
            </p>
          </div>
          <AddressInput
            id={`${fieldId}-test-address`}
            value={testAddress}
            latitude={testLatitude}
            longitude={testLongitude}
            onChange={handleTestAddressChange}
            placeholder={t("simulator.testAddressPlaceholder")}
          />
          <DeliveryTestMap
            storeLatitude={storeLatitude}
            storeLongitude={storeLongitude}
            testLatitude={testLatitude}
            testLongitude={testLongitude}
          />
          {testDistanceKm !== null && (
            <p className="text-muted-foreground flex items-center gap-s text-body-s">
              <MapPinIcon className="size-4 shrink-0" aria-hidden="true" />
              {t("simulator.calculatedDistance")}:{" "}
              <span className="text-foreground font-medium tabular-nums">
                {formatMeasuredKm(testDistanceKm)}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );

  // Beside the switch that needs it: delivery, or pickup points alone, whose
  // distance the customer reads too.
  const distanceUnitRow = (
    <SettingsRow
      label={t("distanceUnit")}
      labelId={`${fieldId}-distance-unit`}
      control={
        <SegmentedControl
          aria-labelledby={`${fieldId}-distance-unit`}
          value={distanceUnit}
          onValueChange={handleDistanceUnitChange}
        >
          {DISTANCE_UNITS.map((unit) => (
            <SegmentedControlItem key={unit} value={unit}>
              {formatDistanceUnit(unit, formatLocale)}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      }
    />
  );

  return (
    <form.AppForm>
      <form.Form
        className="space-y-xl sm:space-y-xxl"
        {...(readOnly
          ? {
              onSubmit: (event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                event.stopPropagation();
              },
            }
          : {})}
      >
        <RootError error={rootError} />

        {/* Delivery: its switch, then the settings of the mode it runs in,
            each card right under the one it depends on (Gleap #32). */}
        <SettingsSection>
          <form.AppField name="enabled">
            {(field) => (
              <field.Switch
                variant="row"
                label={t("enabled")}
                description={t("enabledDescription")}
                disabled={!hasCoordinates}
              >
                {!hasCoordinates && (
                  <Alert variant="error">
                    <WarningIcon className="h-4 w-4" />
                    <AlertDescription className="flex flex-col items-start gap-l">
                      <span className="min-w-0">{t("noCoordinatesWarning")}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        render={<Link href="/online-store/contact" />}
                      >
                        <MapPinIcon className="h-4 w-4" aria-hidden="true" />
                        {t("goToStoreSettings")}
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}
              </field.Switch>
            )}
          </form.AppField>

          {isEnabled && (
            <form.Field name="mode">
              {(field) => (
                <SettingsRow
                  layout="stack"
                  label={t("modeSection")}
                  labelId={`${fieldId}-mode`}
                  control={
                    <div data-demo-target="delivery-mode">
                      <FormRadioCardGroup
                        value={field.state.value}
                        onChange={field.handleChange}
                        labelledBy={`${fieldId}-mode`}
                        options={[
                          {
                            value: "optional",
                            label: t("modeOptional"),
                            description: t("modeOptionalDescription"),
                          },
                          {
                            value: "required",
                            label: t("modeRequired"),
                            description: t("modeRequiredDescription"),
                          },
                          {
                            value: "included",
                            label: t("modeIncluded"),
                            description: t("modeIncludedDescription"),
                          },
                        ]}
                        // Three across only when the card has room for their
                        // descriptions; beside the settings menu they stack.
                        columns={1}
                        indicatorPosition="end"
                        className="@2xl/section:grid-cols-3"
                        errors={field.state.meta.errors}
                      />
                    </div>
                  }
                >
                  {/* What the customer sees for the chosen mode. */}
                  <p className="bg-muted text-foreground/80 corner-m px-l py-m text-body-m">
                    {mode === "optional"
                      ? t("customerAddressNoteOptional")
                      : t("customerAddressNoteRequired")}
                  </p>
                </SettingsRow>
              )}
            </form.Field>
          )}

          {/* Each product's own pickup or delivery, set on its page */}
          {isEnabled && (
            <form.AppField name="perProductDeliveryModeEnabled">
              {(field) => (
                <field.Switch
                  variant="row"
                  label={t("perProductDeliveryModeEnabled")}
                  description={t("perProductDeliveryModeEnabledDescription")}
                >
                  {turnsOffProductModes && (
                    <p className="bg-muted text-foreground/80 corner-m px-l py-m text-body-m">
                      {t("perProductDeliveryModeKeptNote")}
                    </p>
                  )}
                </field.Switch>
              )}
            </form.AppField>
          )}

          {isEnabled && distanceUnitRow}
        </SettingsSection>

        {isEnabled && (
          <>
            {showPricing && (
              <SettingsSection
                title={t("pricingSection")}
                action={
                  // The prices these rates give, in a side panel: beside the
                  // fields, a live preview left them too little room.
                  !readOnly && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsSimulatorOpen(true)}
                    >
                      {t("simulator.open")}
                    </Button>
                  )
                }
              >
                <form.Field name="pricePerDistanceUnit">
                  {(field) => (
                    <SettingsRow
                      label={t("pricePerDistanceUnit", { unit: distanceUnit })}
                      htmlFor={field.name}
                      control={
                        <DecimalInput
                          id={field.name}
                          demoTarget="delivery-price-per-unit"
                          value={field.state.value}
                          onChange={(value) => field.handleChange(value ?? 0)}
                          onBlur={field.handleBlur}
                          invalid={field.state.meta.errors.length > 0}
                          suffix={`${currency}/${unitLabel}`}
                        />
                      }
                    >
                      {fieldError(field.state.meta.errors)}
                    </SettingsRow>
                  )}
                </form.Field>

                <form.Field name="minimumFee">
                  {(field) => (
                    <SettingsRow
                      label={t("minimumFee")}
                      description={t("minimumFeeDescription")}
                      htmlFor={field.name}
                      control={
                        <DecimalInput
                          id={field.name}
                          value={field.state.value}
                          onChange={(value) => field.handleChange(value ?? 0)}
                          onBlur={field.handleBlur}
                          invalid={field.state.meta.errors.length > 0}
                          suffix={currency}
                        />
                      }
                    >
                      {fieldError(field.state.meta.errors)}
                    </SettingsRow>
                  )}
                </form.Field>
              </SettingsSection>
            )}

            <SettingsSection title={t("optionalSection")}>
              <form.Field name="maximumDistance">
                {(field) => (
                  <SettingsRow
                    label={optionalLabel(t("maximumDistance"))}
                    description={t("maximumDistanceDescription")}
                    htmlFor={field.name}
                    control={
                      <DecimalInput
                        id={field.name}
                        value={field.state.value}
                        onChange={field.handleChange}
                        onBlur={field.handleBlur}
                        invalid={field.state.meta.errors.length > 0}
                        suffix={unitLabel}
                        nullable
                      />
                    }
                  >
                    {fieldError(field.state.meta.errors)}
                  </SettingsRow>
                )}
              </form.Field>

              {showPricing && (
                <form.Field name="freeDeliveryThreshold">
                  {(field) => (
                    <SettingsRow
                      label={optionalLabel(t("freeDeliveryThreshold"))}
                      description={t("freeDeliveryThresholdDescription")}
                      htmlFor={field.name}
                      control={
                        <DecimalInput
                          id={field.name}
                          value={field.state.value}
                          onChange={field.handleChange}
                          onBlur={field.handleBlur}
                          invalid={field.state.meta.errors.length > 0}
                          suffix={currency}
                          nullable
                        />
                      }
                    >
                      {fieldError(field.state.meta.errors)}
                    </SettingsRow>
                  )}
                </form.Field>
              )}

              {/* Shown whenever delivery is priced, as in prod: in "required" mode a
              product with its own optional mode makes the cart optional, and the
              minimum then applies at checkout (lib/utils/geo.ts). */}
              {showPricing && (
                <form.Field name="minimumOrderAmountForDelivery">
                  {(field) => (
                    <SettingsRow
                      label={optionalLabel(t("minimumOrderAmountForDelivery"))}
                      description={t("minimumOrderAmountForDeliveryDescription")}
                      htmlFor={field.name}
                      control={
                        <DecimalInput
                          id={field.name}
                          value={field.state.value}
                          onChange={field.handleChange}
                          onBlur={field.handleBlur}
                          invalid={field.state.meta.errors.length > 0}
                          suffix={currency}
                          nullable
                        />
                      }
                    >
                      {fieldError(field.state.meta.errors)}
                    </SettingsRow>
                  )}
                </form.Field>
              )}
            </SettingsSection>

            {/* The landing demos (read-only) play the simulator on the page. */}
            {readOnly && showPricing && (
              <SettingsSection
                title={t("simulator.title")}
                description={t("simulator.description")}
              >
                {simulator}
              </SettingsSection>
            )}
          </>
        )}

        {!readOnly && showPricing && (
          <Drawer
            position={isMobile ? "bottom" : "right"}
            open={isSimulatorOpen}
            onOpenChange={setIsSimulatorOpen}
          >
            <DrawerPopup variant="inset" className="max-w-md" showCloseButton>
              <DrawerHeader>
                <DrawerTitle>{t("simulator.title")}</DrawerTitle>
                <DrawerDescription>{t("simulator.description")}</DrawerDescription>
              </DrawerHeader>
              <DrawerPanel>{simulator}</DrawerPanel>
            </DrawerPopup>
          </Drawer>
        )}

        {/* Pickup and return points: a separate service, its list right under
            its own switch. */}
        <SettingsSection>
          <form.AppField name="multiLocationEnabled">
            {(field) => (
              <field.Switch
                variant="row"
                label={t("multiLocationEnabled")}
                description={t("multiLocationEnabledDescription")}
              />
            )}
          </form.AppField>

          {multiLocationEnabled && !isEnabled && distanceUnitRow}

          {multiLocationEnabled && (
            <SettingsRow
              label={
                <span className="inline-flex flex-wrap items-center gap-m">
                  <span className="break-words">{store.name}</span>
                  <Badge variant="progress">{t("locationsPrimary")}</Badge>
                </span>
              }
              description={store.address || undefined}
            />
          )}

          {multiLocationEnabled &&
            locations.map((location) => (
              <SettingsRow
                key={location.id}
                label={
                  <span className="inline-flex flex-wrap items-center gap-m">
                    <span className="break-words">{location.name}</span>
                    {!location.isActive && (
                      <Badge variant="expired">{t("locationsInactive")}</Badge>
                    )}
                  </span>
                }
                description={location.address}
              >
                <div className="flex flex-wrap gap-m">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={readOnly}
                    onClick={() => openLocationForm(location)}
                  >
                    {t("locationsEdit")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={readOnly}
                    onClick={() => handleToggleLocationActive(location)}
                  >
                    {location.isActive ? t("locationsDeactivate") : t("locationsReactivate")}
                  </Button>
                </div>
              </SettingsRow>
            ))}

          {multiLocationEnabled && (
            <div className="space-y-l">
              <p className="text-muted-foreground max-w-prose text-body-m">
                {t("locationsDescription")}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={readOnly}
                onClick={() => openLocationForm()}
              >
                <MapPinIcon className="h-4 w-4" aria-hidden="true" />
                {t("locationsAdd")}
              </Button>
            </div>
          )}
        </SettingsSection>

        {/* A side drawer, not a dialog: the form is long, the map needs
            room, and the page stays in view beside it. */}
        {!readOnly && (
          <Drawer
            position={isMobile ? "bottom" : "right"}
            open={locationFormOpen}
            onOpenChange={setLocationFormOpen}
          >
            <DrawerPopup variant="inset" className="max-w-md" showCloseButton>
              <DrawerHeader>
                <DrawerTitle>
                  {editingLocation ? t("locationsEdit") : t("locationsAdd")}
                </DrawerTitle>
                <DrawerDescription>{t("locationsDialogDescription")}</DrawerDescription>
              </DrawerHeader>
              <DrawerPanel>
                <div className="space-y-xl">
                  <div className="grid gap-m">
                    <Label htmlFor="location-name">{t("locationsName")}</Label>
                    <Input
                      id="location-name"
                      value={locationName}
                      onChange={(event) => setLocationName(event.target.value)}
                    />
                  </div>
                  <div className="grid gap-m">
                    <Label htmlFor={`${fieldId}-location-address`}>{t("locationsAddress")}</Label>
                    <AddressInput
                      id={`${fieldId}-location-address`}
                      value={locationAddress}
                      latitude={locationLatitude}
                      longitude={locationLongitude}
                      onChange={handleLocationAddressChange}
                    />
                  </div>
                  {/* Where it sits, next to the store. */}
                  {addressTestingEnabled && (
                    <DeliveryTestMap
                      storeLatitude={storeLatitude}
                      storeLongitude={storeLongitude}
                      testLatitude={locationLatitude}
                      testLongitude={locationLongitude}
                    />
                  )}
                </div>
              </DrawerPanel>
              <DrawerFooter>
                <Button
                  data-dismiss
                  type="button"
                  variant="ghost"
                  onClick={() => setLocationFormOpen(false)}
                >
                  {tCommon("cancel")}
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveLocation}
                  disabled={!locationName.trim() || !locationAddress.trim() || isPending}
                >
                  {tCommon("save")}
                </Button>
              </DrawerFooter>
            </DrawerPopup>
          </Drawer>
        )}

        {!readOnly && (
          <FloatingSaveBar
            isDirty={isDirty}
            changeCount={changeCount}
            isLoading={isPending}
            onReset={() => form.reset()}
          />
        )}
      </form.Form>
    </form.AppForm>
  );
};

interface DecimalInputProps {
  id: string;
  value: number | null;
  onChange: (value: number | null) => void;
  onBlur?: () => void;
  invalid?: boolean;
  /** The unit after the figure: "EUR", "EUR/km", "mi". */
  suffix: string;
  /** Empty is "no limit" (null) instead of 0. */
  nullable?: boolean;
  demoTarget?: string;
}

/**
 * A figure with its unit, without the browser's up/down arrows: digits and
 * one decimal separator (a comma or a point), at most two decimals, kept as
 * typed until the field is left, then shown in the reader's own format.
 */
const DecimalInput = ({
  id,
  value,
  onChange,
  onBlur,
  invalid,
  suffix,
  nullable = false,
  demoTarget,
}: DecimalInputProps) => {
  const locale = useLocale();
  const [draft, setDraft] = useState<string | null>(null);
  const shown =
    value === null
      ? ""
      : new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: false }).format(
          value,
        );

  return (
    <InputGroup>
      <InputGroupInput
        id={id}
        data-demo-target={demoTarget}
        inputMode="decimal"
        autoComplete="off"
        className="tabular-nums"
        placeholder={nullable ? "–" : undefined}
        value={draft ?? shown}
        onChange={(event) => {
          const typed = event.target.value.replace(/[^\d.,]/g, "");
          const draftValue = typed.match(/^\d{0,6}(?:[.,]\d{0,2})?/)?.[0] ?? "";
          setDraft(draftValue);
          const parsed = Number.parseFloat(draftValue.replace(",", "."));
          if (Number.isNaN(parsed)) onChange(nullable ? null : 0);
          else onChange(parsed);
        }}
        onBlur={() => {
          setDraft(null);
          onBlur?.();
        }}
        aria-invalid={invalid}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupText>{suffix}</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  );
};

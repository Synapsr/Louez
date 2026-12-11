"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { z } from "zod";
import Link from "next/link";
import { toastManager } from "@louez/ui";
import {
  GiftIcon,
  MapPinIcon,
  PackageIcon,
  SearchIcon,
  TruckIcon,
  WarningIcon,
} from "@louez/ui/icons";
import { useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";

import { Button } from "@louez/ui";
import { Input } from "@louez/ui";
import { Alert, AlertDescription } from "@louez/ui";
import { Badge } from "@louez/ui";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@louez/ui";
import { Label } from "@louez/ui";
import { Slider } from "@louez/ui";
import {
  Dialog,
  DialogPopup,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogPanel,
  DialogFooter,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { AddressInput } from "@/components/ui/address-input";
import { DeliveryTestMap } from "@/components/dashboard/delivery-test-map";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import { calculateHaversineDistance } from "@/lib/utils/geo";
import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { formatCurrency } from "@louez/utils";
import type { StoreSettings, DeliverySettings } from "@louez/types";
import { useAppForm } from "@/hooks/form/form";
import { getFieldError } from "@/hooks/form/form-context";
import { RootError } from "@/components/form/root-error";

const DELIVERY_MODES = ["optional", "required", "included"] as const;

const createDeliverySettingsSchema = (
  t: (key: string, params?: Record<string, string | number | Date>) => string,
) =>
  z.object({
    enabled: z.boolean(),
    multiLocationEnabled: z.boolean(),
    perProductDeliveryModeEnabled: z.boolean(),
    mode: z.enum(DELIVERY_MODES),
    pricePerKm: z
      .number()
      .min(0, t("minValue", { min: 0 }))
      .max(100, t("maxValue", { max: 100 })),
    minimumFee: z
      .number()
      .min(0, t("minValue", { min: 0 }))
      .max(1000, t("maxValue", { max: 1000 })),
    maximumDistance: z
      .number()
      .min(1, t("minValue", { min: 1 }))
      .max(500, t("maxValue", { max: 500 }))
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

  const deliverySettingsSchema = createDeliverySettingsSchema(tValidation);

  const currentDelivery: DeliverySettings = store.settings?.delivery || {
    enabled: false,
    mode: "optional",
    pricePerKm: 1.5,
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
      pricePerKm: currentDelivery.pricePerKm,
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
          pricePerKm: String(value.pricePerKm),
          minimumFee: String(value.minimumFee),
          maximumDistanceKm: value.maximumDistance,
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

  const isDirty = useStore(form.store, (s) => s.isDirty);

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
  const pricePerKm = useStore(form.store, (s) => s.values.pricePerKm);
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
  const [isAddressDialogOpen, setIsAddressDialogOpen] = useState(false);
  const [testAddress, setTestAddress] = useState("");
  const [testLatitude, setTestLatitude] = useState<number | null>(null);
  const [testLongitude, setTestLongitude] = useState<number | null>(null);
  const [testDistance, setTestDistance] = useState<number | null>(null);
  const [locationFormOpen, setLocationFormOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<StoreLocation | null>(null);
  const [locationName, setLocationName] = useState("");
  const [locationAddress, setLocationAddress] = useState("");
  const [locationLatitude, setLocationLatitude] = useState<number | null>(null);
  const [locationLongitude, setLocationLongitude] = useState<number | null>(null);

  // Store coordinates for distance calculation
  const storeLatitude = store.latitude ? parseFloat(store.latitude) : null;
  const storeLongitude = store.longitude ? parseFloat(store.longitude) : null;

  // Calculate example delivery cost (per leg)
  const getExampleCost = (distance: number) => {
    const cost = distance * pricePerKm;
    return Math.max(cost, minimumFee);
  };

  // Calculate simulated delivery fee (per leg)
  const getSimulatedFee = () => {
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

    // Check if distance exceeds maximum
    if (maximumDistance && simDistance > maximumDistance) {
      return { fee: 0, isFree: false, reason: "tooFar" as const };
    }

    // Calculate per-leg fee
    const calculatedFee = simDistance * pricePerKm;
    const fee = Math.max(calculatedFee, minimumFee);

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

    if (latitude && longitude && storeLatitude && storeLongitude) {
      const distance = calculateHaversineDistance(
        storeLatitude,
        storeLongitude,
        latitude,
        longitude,
      );
      setTestDistance(Math.round(distance * 10) / 10);
    } else {
      setTestDistance(null);
    }
  };

  const handleApplyTestDistance = () => {
    if (testDistance !== null) {
      setSimDistance(testDistance);
    }
    setIsAddressDialogOpen(false);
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
      <span className="text-muted-foreground text-body-s font-regular">({tCommon("optional")})</span>
    </>
  );

  const exampleDistance = 15;
  const exampleFee = getExampleCost(exampleDistance);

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
                            icon: PackageIcon,
                          },
                          {
                            value: "required",
                            label: t("modeRequired"),
                            description: t("modeRequiredDescription"),
                            icon: TruckIcon,
                          },
                          {
                            value: "included",
                            label: t("modeIncluded"),
                            description: t("modeIncludedDescription"),
                            icon: GiftIcon,
                          },
                        ]}
                        // Three across only when the card has room for their
                        // descriptions; beside the settings menu they stack.
                        columns={1}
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
        </SettingsSection>

        {isEnabled && showPricing && (
          <SettingsSection title={t("pricingSection")}>
            <form.Field name="pricePerKm">
              {(field) => (
                <SettingsRow
                  label={t("pricePerKm")}
                  description={t("pricePerKmDescription")}
                  htmlFor={field.name}
                  control={
                    <InputGroup>
                      <InputGroupInput
                        id={field.name}
                        data-demo-target="delivery-price-per-km"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={100}
                        step={0.1}
                        value={field.state.value}
                        onChange={(e) => field.handleChange(parseFloat(e.target.value) || 0)}
                        onBlur={field.handleBlur}
                        aria-invalid={field.state.meta.errors.length > 0}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>{currency}/km</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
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
                    <InputGroup>
                      <InputGroupInput
                        id={field.name}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={1000}
                        step={0.5}
                        value={field.state.value}
                        onChange={(e) => field.handleChange(parseFloat(e.target.value) || 0)}
                        onBlur={field.handleBlur}
                        aria-invalid={field.state.meta.errors.length > 0}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>{currency}</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  }
                >
                  {fieldError(field.state.meta.errors)}
                </SettingsRow>
              )}
            </form.Field>

            {/* A worked example with the prices above: each trip is billed. */}
            <div>
              <div className="bg-muted text-foreground/80 space-y-xs corner-m px-l py-m text-body-m tabular-nums">
                <p className="text-foreground font-medium">{t("exampleTitle")}</p>
                <p>
                  {t("example", {
                    distance: exampleDistance,
                    fee: formatCurrency(exampleFee, currency),
                  })}
                </p>
                <p>{t("exampleLegs", { total: formatCurrency(exampleFee * 2, currency) })}</p>
              </div>
            </div>
          </SettingsSection>
        )}

        {isEnabled && (
          <SettingsSection title={t("optionalSection")}>
            <form.Field name="maximumDistance">
              {(field) => (
                <SettingsRow
                  label={optionalLabel(t("maximumDistance"))}
                  description={t("maximumDistanceDescription")}
                  htmlFor={field.name}
                  control={
                    <InputGroup>
                      <InputGroupInput
                        id={field.name}
                        type="number"
                        inputMode="decimal"
                        min={1}
                        max={500}
                        placeholder="-"
                        value={field.state.value ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          field.handleChange(val === "" ? null : parseFloat(val));
                        }}
                        onBlur={field.handleBlur}
                        aria-invalid={field.state.meta.errors.length > 0}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>km</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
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
                      <InputGroup>
                        <InputGroupInput
                          id={field.name}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100000}
                          placeholder="-"
                          value={field.state.value ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            field.handleChange(val === "" ? null : parseFloat(val));
                          }}
                          onBlur={field.handleBlur}
                          aria-invalid={field.state.meta.errors.length > 0}
                        />
                        <InputGroupAddon align="inline-end">
                          <InputGroupText>{currency}</InputGroupText>
                        </InputGroupAddon>
                      </InputGroup>
                    }
                  >
                    {fieldError(field.state.meta.errors)}
                  </SettingsRow>
                )}
              </form.Field>
            )}

            {/* The order minimum only applies when the customer may choose
                pickup instead (isDeliveryOrderAmountEligible). */}
            {mode === "optional" && (
              <form.Field name="minimumOrderAmountForDelivery">
                {(field) => (
                  <SettingsRow
                    label={optionalLabel(t("minimumOrderAmountForDelivery"))}
                    description={t("minimumOrderAmountForDeliveryDescription")}
                    htmlFor={field.name}
                    control={
                      <InputGroup>
                        <InputGroupInput
                          id={field.name}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100000}
                          placeholder="-"
                          value={field.state.value ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            field.handleChange(val === "" ? null : parseFloat(val));
                          }}
                          onBlur={field.handleBlur}
                          aria-invalid={field.state.meta.errors.length > 0}
                        />
                        <InputGroupAddon align="inline-end">
                          <InputGroupText>{currency}</InputGroupText>
                        </InputGroupAddon>
                      </InputGroup>
                    }
                  >
                    {fieldError(field.state.meta.errors)}
                  </SettingsRow>
                )}
              </form.Field>
            )}
          </SettingsSection>
        )}

        {/* Price simulator - only when the customer pays for delivery */}
        {isEnabled && showPricing && (
          <div data-demo-target="delivery-simulator">
            <SettingsSection
              title={t("simulator.title")}
              description={t("simulator.description")}
              action={
                hasCoordinates &&
                addressTestingEnabled && (
                  <Dialog
                    open={isAddressDialogOpen}
                    onOpenChange={(open) => {
                      setIsAddressDialogOpen(open);
                      if (open) {
                        setTestAddress("");
                        setTestLatitude(null);
                        setTestLongitude(null);
                        setTestDistance(null);
                      }
                    }}
                  >
                    <DialogTrigger render={<Button variant="outline" size="sm" />}>
                      <SearchIcon className="h-4 w-4" aria-hidden="true" />
                      {t("simulator.testAddress")}
                    </DialogTrigger>
                    <DialogPopup className="sm:max-w-lg">
                      <DialogHeader sky="lagon" layout="hero" heroKey={<SearchIcon />}>
                        <DialogTitle>{t("simulator.testAddressTitle")}</DialogTitle>
                        <DialogDescription>
                          {t("simulator.testAddressDescription")}
                        </DialogDescription>
                      </DialogHeader>
                      <DialogPanel>
                        <div className="space-y-xl">
                          <div>
                            <Label htmlFor={`${fieldId}-test-address`} className="sr-only">
                              {t("simulator.testAddressTitle")}
                            </Label>
                            <AddressInput
                              id={`${fieldId}-test-address`}
                              value={testAddress}
                              latitude={testLatitude}
                              longitude={testLongitude}
                              onChange={handleTestAddressChange}
                              placeholder={t("simulator.testAddressPlaceholder")}
                            />
                          </div>

                          <DeliveryTestMap
                            storeLatitude={storeLatitude}
                            storeLongitude={storeLongitude}
                            testLatitude={testLatitude}
                            testLongitude={testLongitude}
                          />

                          {testDistance !== null && (
                            <div className="bg-muted flex items-center justify-between gap-l corner-m p-l">
                              <div className="flex min-w-0 items-center gap-m text-body-m">
                                <MapPinIcon
                                  className="text-muted-foreground h-4 w-4 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{t("simulator.calculatedDistance")}</span>
                              </div>
                              <span className="shrink-0 text-body-l font-heavy tabular-nums">
                                {testDistance} km
                              </span>
                            </div>
                          )}
                        </div>
                      </DialogPanel>
                      <DialogFooter variant="stacked">
                        <Button
                          variant="ghost"
                          size="lg"
                          onClick={() => setIsAddressDialogOpen(false)}
                        >
                          {tCommon("cancel")}
                        </Button>
                        <Button
                          size="xl"
                          onClick={handleApplyTestDistance}
                          disabled={testDistance === null}
                        >
                          {t("simulator.applyDistance")}
                        </Button>
                      </DialogFooter>
                    </DialogPopup>
                  </Dialog>
                )
              }
            >
              {/* Distance */}
              <div className="space-y-l">
                <div className="flex items-center justify-between gap-l">
                  <Label id={`${fieldId}-sim-distance`}>{t("simulator.distance")}</Label>
                  <span className="text-body-m font-medium tabular-nums">{simDistance} km</span>
                </div>
                <Slider
                  data-demo-target="delivery-distance"
                  aria-labelledby={`${fieldId}-sim-distance`}
                  value={[simDistance]}
                  onValueChange={(value) => setSimDistance(Array.isArray(value) ? value[0] : value)}
                  min={1}
                  max={maximumDistance || 100}
                  step={1}
                  className="w-full"
                />
                <div className="text-muted-foreground flex justify-between text-body-s">
                  <span>1 km</span>
                  <span>{maximumDistance || 100} km</span>
                </div>
              </div>

              {/* Order total, when a threshold depends on it */}
              {(freeDeliveryThreshold || (minimumOrderAmountForDelivery && mode === "optional")) && (
                <div className="space-y-l">
                  <div className="flex items-center justify-between gap-l">
                    <Label id={`${fieldId}-sim-order`}>{t("simulator.orderTotal")}</Label>
                    <span className="text-body-m font-medium tabular-nums">
                      {formatCurrency(simOrderTotal, currency)}
                    </span>
                  </div>
                  <Slider
                    data-demo-target="delivery-order-total"
                    aria-labelledby={`${fieldId}-sim-order`}
                    value={[simOrderTotal]}
                    onValueChange={(value) =>
                      setSimOrderTotal(Array.isArray(value) ? value[0] : value)
                    }
                    min={0}
                    max={Math.max(
                      (freeDeliveryThreshold ?? 0) * 1.5,
                      (minimumOrderAmountForDelivery ?? 0) * 1.5,
                      500,
                    )}
                    step={10}
                    className="w-full"
                  />
                  <div className="text-muted-foreground flex justify-between gap-l text-body-s">
                    <span className="shrink-0">{formatCurrency(0, currency)}</span>
                    <div className="flex min-w-0 flex-col items-end gap-xs text-right">
                      {minimumOrderAmountForDelivery && mode === "optional" && (
                        <span className="text-primary-ink font-medium">
                          {t("simulator.availableAbove", {
                            amount: formatCurrency(minimumOrderAmountForDelivery, currency),
                          })}
                        </span>
                      )}
                      {freeDeliveryThreshold && (
                        <span className="text-success font-medium">
                          {t("simulator.freeAbove", {
                            amount: formatCurrency(freeDeliveryThreshold, currency),
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Result (wrapped: the card spaces its direct children) */}
              <div>
                <div
                  data-demo-target="delivery-simulator-result"
                  className="bg-muted corner-m p-xl"
                >
                  <div className="flex items-center justify-between gap-xl">
                    <div className="min-w-0 space-y-xs">
                      <p className="text-muted-foreground text-body-m">{t("simulator.result")}</p>
                      {simResult.reason === "tooFar" && maximumDistance && (
                        <p className="text-destructive text-body-m">
                          {t("simulator.tooFar", { max: maximumDistance })}
                        </p>
                      )}
                      {simResult.reason === "minimumOrder" && minimumOrderAmountForDelivery && (
                        <p className="text-destructive text-body-m">
                          {t("simulator.minimumOrderNotMet", {
                            amount: formatCurrency(minimumOrderAmountForDelivery, currency),
                          })}
                        </p>
                      )}
                      {simResult.reason === "threshold" && (
                        <p className="text-success text-body-m">{t("simulator.freeDeliveryApplied")}</p>
                      )}
                      {simResult.reason === "calculated" && simResult.fee === minimumFee && (
                        <p className="text-muted-foreground text-body-m">
                          {t("simulator.minimumApplied")}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      {simResult.reason === "tooFar" || simResult.reason === "minimumOrder" ? (
                        <span className="text-destructive text-body-l font-heavy">
                          {t("simulator.notAvailable")}
                        </span>
                      ) : simResult.isFree ? (
                        <span className="text-success text-body-l font-heavy">
                          {t("simulator.free")}
                        </span>
                      ) : (
                        <span className="text-primary-ink text-body-xxl font-heavy tabular-nums">
                          {formatCurrency(simResult.fee, currency)}
                        </span>
                      )}
                    </div>
                  </div>

                  {simResult.reason === "calculated" && (
                    <div className="border-border/70 text-muted-foreground mt-l space-y-xs edge-t-s pt-l text-body-s tabular-nums">
                      <div className="flex justify-between gap-l">
                        <span>{t("simulator.distanceLabel")}</span>
                        <span>{simDistance} km</span>
                      </div>
                      <div className="flex justify-between gap-l">
                        <span>{t("simulator.rateLabel")}</span>
                        <span className="text-right">
                          {simDistance} km × {formatCurrency(pricePerKm, currency)}/km
                        </span>
                      </div>
                      {simResult.fee === minimumFee && (
                        <div className="text-primary-ink flex justify-between gap-l">
                          <span>{t("simulator.minimumLabel")}</span>
                          <span>{formatCurrency(minimumFee, currency)}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </SettingsSection>
          </div>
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

        {!readOnly && (
          <Dialog open={locationFormOpen} onOpenChange={setLocationFormOpen}>
            <DialogPopup>
              <DialogHeader sky="lagon" layout="hero" heroKey={<MapPinIcon />}>
                <DialogTitle>{editingLocation ? t("locationsEdit") : t("locationsAdd")}</DialogTitle>
                <DialogDescription>{t("locationsDialogDescription")}</DialogDescription>
              </DialogHeader>
              <DialogPanel>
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
                </div>
              </DialogPanel>
              <DialogFooter variant="stacked">
                <Button
                  type="button"
                  variant="ghost"
                  size="lg"
                  onClick={() => setLocationFormOpen(false)}
                >
                  {tCommon("cancel")}
                </Button>
                <Button
                  type="button"
                  size="xl"
                  onClick={handleSaveLocation}
                  disabled={!locationName.trim() || !locationAddress.trim() || isPending}
                >
                  {tCommon("save")}
                </Button>
              </DialogFooter>
            </DialogPopup>
          </Dialog>
        )}

        {!readOnly && (
          <FloatingSaveBar isDirty={isDirty} isLoading={isPending} onReset={() => form.reset()} />
        )}
      </form.Form>
    </form.AppForm>
  );
};

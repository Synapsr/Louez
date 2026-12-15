"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useRouter, useSearchParams } from "next/navigation";

import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Calendar,
  Check,
  FileText,
  Mail,
  MailX,
  PenLine,
  Percent,
  Plus,
  ShieldCheckIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import type { PricingMode, UnitAttributes } from "@louez/types";
import { toastManager } from "@louez/ui";
import { Button } from "@louez/ui";
import { Input } from "@louez/ui";
import { Textarea } from "@louez/ui";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { InputPrice, StepActions, Tabs, TabsList, TabsTrigger } from "@louez/ui";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { Label } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import { invalidateReservationList } from "@/lib/orpc/invalidation";
import { trackOpenReplayEvent } from "@/lib/openreplay/client";
import { openReplayEvents } from "@/lib/openreplay/events";
import { orpc } from "@/lib/orpc/react";
import {
  dashboardReservationAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";
import { getDashboardReservationBackHref } from "@/lib/dashboard/util.reservation-navigation";
import { formatStoreDate } from "@/lib/utils/store-date";

import { useAppForm } from "@/hooks/form/form";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useMediaQuery } from "@/hooks/use-media-query";

import { useStoreTimezone } from "@/contexts/store-context";

import { getManualReservationAvailability } from "../actions";
import { NewReservationConfirmDrawer } from "./components/new-reservation-confirm-drawer";
import { NewReservationStepCustomer } from "./components/new-reservation-step-customer";
import { NewReservationStepDelivery } from "./components/new-reservation-step-delivery";
import { NewReservationStepProducts } from "./components/new-reservation-step-products";
import {
  NewReservationSummaryPanel,
  type ReservationSectionId,
} from "./components/new-reservation-summary-panel";
import { useNewReservationDelivery } from "./hooks/use-new-reservation-delivery";
import { useNewReservationPricing } from "./hooks/use-new-reservation-pricing";
import {
  getPeriodAvailability,
  useNewReservationWarnings,
} from "./hooks/use-new-reservation-warnings";
import { useReservationDurationLabel } from "./hooks/use-reservation-duration-label";
import type {
  Customer,
  CustomItem,
  ManualReservationUnitAvailability,
  NewReservationFormComponentApi,
  NewReservationFormProps,
  NewReservationFormValues,
  ReservationProductBundle,
  SelectedProduct,
  StepFieldName,
} from "./types";
import {
  buildBulkDiscountPreview,
  calculateBulkDiscountAmount,
  getCommonBulkDiscountPercentage,
  isValidBulkDiscountPercentage,
} from "./utils/bulk-discount";
import { NetGrossPrice } from "./utils/net-gross-price";
import { buildRecapDeliveryLeg, buildRecapItemLines } from "./utils/recap-lines";
import { buildProductCombinations, getLineQuantityConstraints } from "./utils/variant-lines";
import { createManualReservationSchema } from "./validation";

function createLineId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `line_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function pricingModeToBasePeriodMinutes(mode: PricingMode): number {
  if (mode === "hour") return 60;
  if (mode === "week") return 10080;
  return 1440;
}

type PriceOverrideMode = "unit" | "total" | "percent";

type ManualReservationShortfall = {
  productId: string;
  productName: string;
  combinationKey: string | null;
  requested: number;
  available: number;
};

function isInsufficientCapacityResult(result: unknown): result is {
  error: "errors.insufficientCapacity";
  shortfalls: ManualReservationShortfall[];
} {
  if (!result || typeof result !== "object") {
    return false;
  }

  return (
    "error" in result &&
    result.error === "errors.insufficientCapacity" &&
    "shortfalls" in result &&
    Array.isArray(result.shortfalls)
  );
}

export function NewReservationForm({
  onReservationCreated,
  openReplaySource,
  customers,
  products,
  bundles = [],
  tulipInsuranceMode,
  businessHours,
  advanceNoticeMinutes = 0,
  pendingBlocksAvailability = true,
  turnoverBufferMinutes = 0,
  existingReservations = [],
  deliverySettings,
  storeLatitude,
  storeLongitude,
  storeAddress,
  storeLocations,
}: NewReservationFormProps & { onReservationCreated: () => void }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const timezone = useStoreTimezone();
  const t = useTranslations("dashboard.reservations.manualForm");
  const tReservation = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const tValidation = useTranslations("validation");
  const { intl: formatLocale } = useFormatLocale();
  const posthog = usePostHog();

  useEffect(() => {
    trackOpenReplayEvent(openReplayEvents.dashboardReservationCreationStarted, {
      journey: "reservation_creation",
      step: "started",
      source: openReplaySource,
    });

    posthog.capture(productAnalyticsEvents.dashboardReservationCreationStarted, {
      ...dashboardReservationAnalyticsBaseProperties,
      source: openReplaySource,
    });
  }, [openReplaySource, posthog]);

  const getTimeSlotsForDate = (date: Date | undefined): { minTime: string; maxTime: string } => {
    void date;
    return { minTime: "00:00", maxTime: "23:30" };
  };

  const [endDatePickerOpen, setEndDatePickerOpen] = useState(false);

  // Default time for new date selections: current time rounded up to next 30min slot
  const defaultTimeSlot = useMemo(() => {
    const now = new Date();
    const totalMinutes = now.getHours() * 60 + now.getMinutes();
    const rounded = Math.ceil(totalMinutes / 30) * 30;
    const h = Math.floor(rounded / 60);
    const m = rounded % 60;
    if (h >= 24) return "23:30";
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
  }, []);

  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([]);
  const [selectedProducts, setSelectedProducts] = useState<SelectedProduct[]>([]);
  const [selectedProductLineIds, setSelectedProductLineIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [customItems, setCustomItems] = useState<CustomItem[]>([]);
  const [showCustomItemDialog, setShowCustomItemDialog] = useState(false);
  const [customItemForm, setCustomItemForm] = useState({
    name: "",
    description: "",
    unitPrice: "",
    totalPrice: "",
    deposit: "",
    quantity: "1",
    pricingMode: "day" as PricingMode,
  });
  const [priceInputMode, setPriceInputMode] = useState<"unit" | "total">("total");
  const [bulkDiscountDialog, setBulkDiscountDialog] = useState<{
    isOpen: boolean;
    percentage: number | null;
    mode: "apply" | "edit";
  }>({ isOpen: false, percentage: null, mode: "apply" });
  const [sendConfirmationEmail, setSendConfirmationEmail] = useState(true);
  const [globalDiscount, setGlobalDiscount] = useState<{
    mode: "amount" | "percent";
    value: number | null;
  }>({ mode: "amount", value: null });
  const [depositOverride, setDepositOverride] = useState<number | null>(null);
  const sendAsQuoteRef = useRef(false);
  const [tulipInsuranceOptIn, setTulipInsuranceOptIn] = useState(
    tulipInsuranceMode === "required" || tulipInsuranceMode === "optional",
  );
  const [overbookingDialog, setOverbookingDialog] = useState<{
    isOpen: boolean;
    shortfalls: ManualReservationShortfall[];
  }>({
    isOpen: false,
    shortfalls: [],
  });

  // Below `lg` the summary aside stacks under every section, far from the
  // sticky action bar — matches the `lg:flex-row` switch on the layout below.
  const isSummaryBelowFold = useMediaQuery("(max-width: 1023px)");
  const [confirmDrawer, setConfirmDrawer] = useState<{ isOpen: boolean; asQuote: boolean }>({
    isOpen: false,
    asQuote: false,
  });
  const [emailConfirmDialog, setEmailConfirmDialog] = useState<{
    isOpen: boolean;
    values: NewReservationFormValues | null;
  }>({
    isOpen: false,
    values: null,
  });
  const [productionEndDatePickerOpen, setProductionEndDatePickerOpen] = useState(false);
  const pendingSubmitValuesRef = useRef<NewReservationFormValues | null>(null);

  const isDeliveryEnabled = Boolean(
    (deliverySettings?.enabled && storeLatitude != null && storeLongitude != null) ||
    deliverySettings?.multiLocationEnabled,
  );

  // Price override dialog state. The admin can express the new price as a
  // unit price, a total for the period, or a discount percentage — all three
  // resolve to the same stored unit price.
  const [priceOverrideDialog, setPriceOverrideDialog] = useState<{
    isOpen: boolean;
    lineId: string | null;
    calculatedPrice: number;
    currentPrice: number;
    pricingMode: PricingMode;
    duration: number;
    quantity: number;
    mode: PriceOverrideMode;
    value: number | null;
  }>({
    isOpen: false,
    lineId: null,
    calculatedPrice: 0,
    currentPrice: 0,
    pricingMode: "day",
    duration: 0,
    quantity: 1,
    mode: "unit",
    value: null,
  });

  const createReservationMutation = useMutation({
    ...orpc.dashboard.reservations.createManualReservation.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationList(queryClient);
      },
    }),
  });

  const getActionErrorMessage = (error: unknown) => {
    if (error instanceof Error) {
      if (error.message.startsWith("errors.")) {
        return tErrors(error.message.replace("errors.", ""));
      }
      return error.message;
    }

    return tErrors("generic");
  };

  const getFieldErrorMessage = (error: unknown) => {
    if (typeof error === "string" && error.length > 0) {
      return error;
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string"
    ) {
      return error.message;
    }

    return tErrors("generic");
  };

  function trackStepValidationFailed(stepId: string, failedFields: string[]) {
    posthog.capture(productAnalyticsEvents.dashboardReservationStepValidationFailed, {
      ...dashboardReservationAnalyticsBaseProperties,
      step: stepId,
      failed_fields: failedFields,
      source: openReplaySource,
    });
  }

  type SectionValidationFailure = {
    section: ReservationSectionId;
    failedFields: string[];
  };

  const scrollToSection = (sectionId: ReservationSectionId) => {
    document
      .getElementById(`section-${sectionId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const getSectionErrorMessage = (sectionId: ReservationSectionId) => {
    switch (sectionId) {
      case "customer":
        return t("selectCustomerError");
      case "period":
        return t("selectDatesError");
      case "products":
        return t("addItemError");
      case "delivery":
        return t("deliveryHasError");
    }
  };

  // Sections whose state lives outside the form (product lines, delivery hook)
  // are validated here; form fields are covered by the Zod schema.
  function getNonFieldSectionFailures(): SectionValidationFailure[] {
    const failures: SectionValidationFailure[] = [];

    if (selectedProducts.length === 0 && customItems.length === 0) {
      failures.push({ section: "products", failedFields: ["items"] });
    }

    if (isDeliveryEnabled && !delivery.canContinue) {
      failures.push({ section: "delivery", failedFields: ["delivery"] });
    }

    return failures;
  }

  function getFieldSectionFailures(): SectionValidationFailure[] {
    const sections: Array<[ReservationSectionId, StepFieldName[]]> = [
      ["customer", ["customerId"]],
      ["period", ["startDate", "endDate"]],
    ];

    const failures: SectionValidationFailure[] = [];
    for (const [section, fields] of sections) {
      const failedFields = fields.filter(
        (name) => (form.getFieldMeta(name)?.errors?.length ?? 0) > 0,
      );
      if (failedFields.length > 0) {
        failures.push({ section, failedFields });
      }
    }

    return failures;
  }

  const handleInvalidSections = (failures: SectionValidationFailure[]) => {
    if (failures.length === 0) return;

    for (const failure of failures) {
      trackStepValidationFailed(failure.section, failure.failedFields);
    }

    toastManager.add({
      title: getSectionErrorMessage(failures[0].section),
      type: "error",
    });
    scrollToSection(failures[0].section);
  };

  const submitManualReservation = async (
    value: NewReservationFormValues,
    options: { allowOverbooking?: boolean; sendConfirmationEmail?: boolean } = {},
  ) => {
    if (!value.startDate || (!value.hasNoEndTime && !value.endDate)) {
      toastManager.add({ title: t("selectDatesError"), type: "error" });
      return;
    }

    const effectiveSendConfirmationEmail =
      options.sendConfirmationEmail !== undefined
        ? options.sendConfirmationEmail
        : sendConfirmationEmail;
    if (options.sendConfirmationEmail !== undefined) {
      setSendConfirmationEmail(options.sendConfirmationEmail);
    }

    try {
      const effectiveTulipInsuranceOptIn =
        tulipInsuranceMode === "required"
          ? true
          : tulipInsuranceMode === "optional"
            ? tulipInsuranceOptIn
            : false;

      const result = await createReservationMutation.mutateAsync({
        payload: {
          customerId: value.customerId,
          startDate: value.startDate,
          endDate: value.hasNoEndTime ? null : (value.endDate ?? null),
          productionStartDate: value.productionStartDate || undefined,
          productionEndDate: value.productionEndDate || undefined,
          items: selectedProducts,
          customItems: customItems.map((item) => ({
            name: item.name,
            description: item.description,
            unitPrice: item.unitPrice,
            deposit: item.deposit,
            quantity: item.quantity,
            pricingMode: item.pricingMode,
          })),
          delivery: {
            outbound:
              delivery.outboundMethod === "address" &&
              delivery.outboundAddress.latitude !== null &&
              delivery.outboundAddress.longitude !== null
                ? {
                    method: "address" as const,
                    address: delivery.outboundAddress.address,
                    city: delivery.outboundAddress.city,
                    postalCode: delivery.outboundAddress.postalCode,
                    country: delivery.outboundAddress.country,
                    latitude: delivery.outboundAddress.latitude,
                    longitude: delivery.outboundAddress.longitude,
                  }
                : {
                    method: "store" as const,
                    locationId: delivery.pickupLocationId,
                  },
            return:
              delivery.returnMethod === "address" &&
              delivery.returnAddress.latitude !== null &&
              delivery.returnAddress.longitude !== null
                ? {
                    method: "address" as const,
                    address: delivery.returnAddress.address,
                    city: delivery.returnAddress.city,
                    postalCode: delivery.returnAddress.postalCode,
                    country: delivery.returnAddress.country,
                    latitude: delivery.returnAddress.latitude,
                    longitude: delivery.returnAddress.longitude,
                  }
                : {
                    method: "store" as const,
                    locationId: delivery.returnLocationId,
                  },
          },
          internalNotes: value.internalNotes || undefined,
          internalTitle: value.internalTitle.trim() || undefined,
          bookedByName: value.bookedByName.trim(),
          discountAmount:
            globalDiscountAmount > 0 ? Math.round(globalDiscountAmount * 100) / 100 : undefined,
          depositOverride: depositOverride ?? undefined,
          tulipInsuranceOptIn: effectiveTulipInsuranceOptIn,
          sendConfirmationEmail:
            Boolean(selectedCustomer?.email) &&
            (sendAsQuoteRef.current || effectiveSendConfirmationEmail),
          sendAsQuote: sendAsQuoteRef.current,
          allowOverbooking: options.allowOverbooking,
        },
      });

      if (isInsufficientCapacityResult(result)) {
        posthog.capture(productAnalyticsEvents.dashboardReservationCapacityBlocked, {
          ...dashboardReservationAnalyticsBaseProperties,
          shortfall_count: result.shortfalls.length,
          shortfall_product_ids: result.shortfalls.map((shortfall) => shortfall.productId),
          source: openReplaySource,
        });
        setOverbookingDialog({
          isOpen: true,
          shortfalls: result.shortfalls,
        });
        return;
      }

      if ("unitConflict" in result && result.unitConflict) {
        posthog.capture(productAnalyticsEvents.dashboardReservationCreationFailed, {
          ...dashboardReservationAnalyticsBaseProperties,
          error_code: result.error,
          source: openReplaySource,
        });
        toastManager.add({
          title: t("unitReservationConflict", {
            identifier: result.unitConflict.identifier,
            start: formatStoreDate(
              result.unitConflict.startDate,
              timezone,
              "SHORT_DATETIME",
              formatLocale,
            ),
            end: formatStoreDate(
              result.unitConflict.endDate,
              timezone,
              "SHORT_DATETIME",
              formatLocale,
            ),
          }),
          type: "error",
        });
        return;
      }

      if ("error" in result && result.error) {
        posthog.capture(productAnalyticsEvents.dashboardReservationCreationFailed, {
          ...dashboardReservationAnalyticsBaseProperties,
          error_code: result.error,
          source: openReplaySource,
        });
        toastManager.add({
          title: tErrors(result.error.replace("errors.", "")),
          type: "error",
        });
        return;
      }

      trackOpenReplayEvent(openReplayEvents.dashboardReservationCreationCompleted, {
        journey: "reservation_creation",
        step: "completed",
        source: openReplaySource,
      });

      toastManager.add({
        title: sendAsQuoteRef.current ? t("quoteSent") : t("reservationCreated"),
        type: "success",
      });
      onReservationCreated();
      const returnTo = searchParams.get("returnTo");
      const nextHref = returnTo
        ? `/dashboard/reservations/${result.reservationId}?returnTo=${encodeURIComponent(returnTo)}`
        : `/dashboard/reservations/${result.reservationId}`;
      router.replace(nextHref);
    } catch (error) {
      posthog.capture(productAnalyticsEvents.dashboardReservationCreationFailed, {
        ...dashboardReservationAnalyticsBaseProperties,
        error_code: error instanceof Error ? error.message : "unknown",
        source: openReplaySource,
      });
      toastManager.add({
        title: getActionErrorMessage(error),
        type: "error",
      });
    }
  };

  const reservationSchema = useMemo(
    () => createManualReservationSchema(tValidation),
    [tValidation],
  );

  const form = useAppForm({
    defaultValues: {
      customerId: "",
      startDate: undefined as Date | undefined,
      endDate: undefined as Date | undefined,
      hasNoEndTime: false,
      productionStartDate: undefined as Date | undefined,
      productionEndDate: undefined as Date | undefined,
      internalTitle: "",
      bookedByName: "",
      internalNotes: "",
    },
    validationLogic: revalidateLogic({
      mode: "submit",
      modeAfterSubmission: "change",
    }),
    validators: {
      onSubmit: reservationSchema,
    },
    onSubmitInvalid: () => {
      handleInvalidSections([...getFieldSectionFailures(), ...getNonFieldSectionFailures()]);
    },
    onSubmit: async ({ value }) => {
      const failures = getNonFieldSectionFailures();
      if (failures.length > 0) {
        handleInvalidSections(failures);
        return;
      }

      // The recap is a confirmation, not a validation step: it only opens
      // once the payload is known-good, so confirming it can never bounce
      // the user back into the form.
      if (isSummaryBelowFold) {
        pendingSubmitValuesRef.current = value;
        setConfirmDrawer({ isOpen: true, asQuote: sendAsQuoteRef.current });
        return;
      }

      if (!sendAsQuoteRef.current) {
        setEmailConfirmDialog({ isOpen: true, values: value });
        return;
      }

      await submitManualReservation(value);
    },
  });

  const watchCustomerId = useStore(form.store, (s) => s.values.customerId);
  const watchStartDate = useStore(form.store, (s) => s.values.startDate as Date | undefined);
  const watchEndDate = useStore(form.store, (s) => s.values.endDate as Date | undefined);
  const watchHasNoEndTime = useStore(form.store, (s) => s.values.hasNoEndTime as boolean);
  const watchProductionStartDate = useStore(
    form.store,
    (s) => s.values.productionStartDate as Date | undefined,
  );
  const watchProductionEndDate = useStore(
    form.store,
    (s) => s.values.productionEndDate as Date | undefined,
  );
  const watchedValues = useStore(form.store, (s) => s.values as NewReservationFormValues);
  const isSaving = createReservationMutation.isPending;

  // Customers created from the picker are live in DB but absent from the server-rendered list.
  const allCustomers = useMemo(
    () => [...createdCustomers, ...customers],
    [createdCustomers, customers],
  );
  const selectedCustomer = allCustomers.find((c) => c.id === watchCustomerId);
  const isNewCustomer = createdCustomers.some((c) => c.id === watchCustomerId);

  const handleCustomerCreated = (customer: Customer) => {
    setCreatedCustomers((prev) => [customer, ...prev]);
    form.setFieldValue("customerId", customer.id);
    clearStepFieldError("customerId");
  };

  const hasSelectedPeriod = Boolean(watchStartDate && (watchHasNoEndTime || watchEndDate));
  const hasValidAvailabilityPeriod = Boolean(
    !watchHasNoEndTime && watchStartDate && watchEndDate && watchEndDate > watchStartDate,
  );
  const availabilityProductIds = useMemo(() => products.map((product) => product.id), [products]);
  const manualAvailabilityQuery = useQuery({
    queryKey: [
      "manual-reservation-availability",
      watchStartDate?.toISOString() ?? null,
      watchEndDate?.toISOString() ?? null,
      availabilityProductIds,
    ],
    queryFn: async () => {
      if (!hasValidAvailabilityPeriod || !watchStartDate || !watchEndDate) {
        return null;
      }

      const result = await getManualReservationAvailability({
        startDate: watchStartDate.toISOString(),
        endDate: watchEndDate.toISOString(),
        productIds: availabilityProductIds,
      });

      if (!result.success) {
        throw new Error(result.error ?? "errors.invalidData");
      }

      return result.availability;
    },
    enabled: hasValidAvailabilityPeriod,
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: "always",
  });
  const serviceAvailability =
    manualAvailabilityQuery.data && !manualAvailabilityQuery.isError
      ? manualAvailabilityQuery.data.products
      : undefined;
  const unitAvailabilityById = useMemo(
    () =>
      new Map<string, ManualReservationUnitAvailability>(
        (manualAvailabilityQuery.data && !manualAvailabilityQuery.isError
          ? manualAvailabilityQuery.data.unitAvailability
          : []
        ).map((unitAvailability) => [unitAvailability.unitId, unitAvailability] as const),
      ),
    [manualAvailabilityQuery.data, manualAvailabilityQuery.isError],
  );

  const { periodWarnings, availabilityWarnings } = useNewReservationWarnings({
    startDate: watchStartDate,
    endDate: watchEndDate,
    selectedProducts,
    products,
    businessHours,
    advanceNoticeMinutes,
    pendingBlocksAvailability,
    turnoverBufferMinutes,
    existingReservations,
    serviceAvailability,
  });
  const periodAvailability = useMemo(
    () =>
      getPeriodAvailability({
        startDate: watchStartDate,
        endDate: watchEndDate,
        pendingBlocksAvailability,
        turnoverBufferMinutes,
        existingReservations,
        serviceAvailability,
      }),
    [
      existingReservations,
      pendingBlocksAvailability,
      serviceAvailability,
      turnoverBufferMinutes,
      watchEndDate,
      watchStartDate,
    ],
  );
  const getPeriodProductAvailability = useCallback(
    (productId: string) => periodAvailability.productsById.get(productId),
    [periodAvailability],
  );

  const {
    calculateDurationForMode,
    duration,
    detailedDuration,
    hasItems,
    subtotal,
    originalSubtotal,
    deposit,
    totalSavings,
    getProductPricingDetails,
    getCustomItemTotal,
  } = useNewReservationPricing({
    startDate: watchStartDate,
    endDate: watchEndDate,
    selectedProducts,
    customItems,
    products,
  });
  const bulkDiscountLines = useMemo(
    () =>
      selectedProducts.flatMap((line) => {
        const product = products.find((candidate) => candidate.id === line.productId);
        if (!product) {
          return [];
        }

        const pricing = getProductPricingDetails(product, line);
        if (pricing.productDuration <= 0) {
          return [];
        }

        return [
          {
            lineId: line.lineId,
            name: product.name,
            quantity: line.quantity,
            duration: pricing.productDuration,
            currentUnitPrice: pricing.effectivePrice,
            bulkDiscountBaseUnitPrice: line.bulkDiscountBaseUnitPrice,
            bulkDiscountPercent: line.bulkDiscountPercent,
          },
        ];
      }),
    [getProductPricingDetails, products, selectedProducts],
  );
  const bulkDiscountAmount = calculateBulkDiscountAmount(bulkDiscountLines);
  const selectedBulkDiscountLines = useMemo(
    () => bulkDiscountLines.filter((line) => selectedProductLineIds.has(line.lineId)),
    [bulkDiscountLines, selectedProductLineIds],
  );
  const selectedDiscountedBulkDiscountLines = useMemo(
    () => selectedBulkDiscountLines.filter((line) => line.bulkDiscountBaseUnitPrice != null),
    [selectedBulkDiscountLines],
  );
  const commonSelectedBulkDiscountPercentage = getCommonBulkDiscountPercentage(
    selectedDiscountedBulkDiscountLines,
  );
  const areAllProductLinesSelected =
    selectedProducts.length > 0 &&
    selectedProducts.every((line) => selectedProductLineIds.has(line.lineId));
  const areSomeProductLinesSelected =
    selectedProductLineIds.size > 0 && !areAllProductLinesSelected;
  const bulkDiscountPreview = useMemo(
    () =>
      bulkDiscountDialog.percentage == null
        ? []
        : buildBulkDiscountPreview(
            bulkDiscountDialog.mode === "edit"
              ? selectedDiscountedBulkDiscountLines.map((line) => ({
                  ...line,
                  currentUnitPrice: line.bulkDiscountBaseUnitPrice ?? line.currentUnitPrice,
                }))
              : selectedBulkDiscountLines,
            bulkDiscountDialog.percentage,
          ),
    [
      bulkDiscountDialog.mode,
      bulkDiscountDialog.percentage,
      selectedBulkDiscountLines,
      selectedDiscountedBulkDiscountLines,
    ],
  );

  const effectiveTulipInsuranceOptInForPreview =
    tulipInsuranceMode === "required"
      ? true
      : tulipInsuranceMode === "optional"
        ? tulipInsuranceOptIn
        : false;
  const tulipInsuranceQuoteItems = useMemo(
    () =>
      selectedProducts
        .filter((item) => item.productId && item.quantity > 0)
        .map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
    [selectedProducts],
  );
  const tulipInsuranceQuoteRequest = useMemo(() => {
    if (
      !effectiveTulipInsuranceOptInForPreview ||
      !watchStartDate ||
      !watchEndDate ||
      watchEndDate < watchStartDate ||
      tulipInsuranceQuoteItems.length === 0
    ) {
      return null;
    }

    if (!watchCustomerId?.trim()) {
      return null;
    }

    return {
      startDate: watchStartDate.toISOString(),
      endDate: watchEndDate.toISOString(),
      tulipInsuranceOptIn: true,
      items: tulipInsuranceQuoteItems,
      customerId: watchCustomerId,
    };
  }, [
    effectiveTulipInsuranceOptInForPreview,
    tulipInsuranceQuoteItems,
    watchCustomerId,
    watchEndDate,
    watchStartDate,
  ]);
  const tulipInsuranceQuoteInput = {
    payload:
      tulipInsuranceQuoteRequest ??
      ({
        startDate: (watchStartDate ?? new Date()).toISOString(),
        endDate: (watchEndDate ?? watchStartDate ?? new Date()).toISOString(),
        tulipInsuranceOptIn: false,
        items: [],
      } as const),
  };
  const tulipInsuranceQuoteQuery = useQuery({
    ...orpc.dashboard.reservations.previewManualTulipQuote.queryOptions({
      input: tulipInsuranceQuoteInput,
    }),
    enabled: tulipInsuranceQuoteRequest !== null,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const isTulipInsuranceQuoteLoading =
    tulipInsuranceQuoteRequest !== null &&
    (tulipInsuranceQuoteQuery.isLoading ||
      (tulipInsuranceQuoteQuery.isFetching && !tulipInsuranceQuoteQuery.data));
  const tulipInsuranceQuotePreview = tulipInsuranceQuoteQuery.data;
  const isTulipInsuranceApplied =
    effectiveTulipInsuranceOptInForPreview && tulipInsuranceQuotePreview?.appliedOptIn === true;
  const tulipInsuranceAmount =
    isTulipInsuranceApplied && tulipInsuranceQuotePreview.amount > 0
      ? tulipInsuranceQuotePreview.amount
      : 0;
  const tulipInsuranceQuoteErrorKey = tulipInsuranceQuoteQuery.isError
    ? "errors.tulipQuoteFailed"
    : (tulipInsuranceQuotePreview?.quoteError ?? null);
  const tulipInsuranceQuoteErrorMessage = tulipInsuranceQuoteErrorKey
    ? tErrors(tulipInsuranceQuoteErrorKey.replace("errors.", ""))
    : null;
  const delivery = useNewReservationDelivery({
    deliverySettings,
    storeLatitude,
    storeLongitude,
    subtotal: subtotal + tulipInsuranceAmount,
  });

  // Commercial discount resolved in currency units; the % mode applies to the
  // pre-delivery subtotal (products + custom items + insurance), like the
  // server-side clamp.
  const discountBase = subtotal + tulipInsuranceAmount;
  const globalDiscountAmount =
    globalDiscount.value == null || globalDiscount.value <= 0
      ? 0
      : globalDiscount.mode === "amount"
        ? Math.min(globalDiscount.value, discountBase)
        : Math.min((discountBase * globalDiscount.value) / 100, discountBase);

  const addProduct = (
    productId: string,
    options: { allowUnavailable?: boolean; selectedUnitId?: string } = {},
  ) => {
    const product = products.find((item) => item.id === productId);
    if (!product) {
      return;
    }

    if (options.selectedUnitId) {
      const selectedUnit = product.searchUnits?.find((unit) => unit.id === options.selectedUnitId);
      if (!selectedUnit) return;

      setSelectedProducts((prev) => {
        if (prev.some((line) => line.selectedUnitId === selectedUnit.id)) {
          return prev;
        }

        const nextLine: SelectedProduct = {
          lineId: createLineId(),
          productId,
          quantity: 1,
          selectedUnitId: selectedUnit.id,
          ...(selectedUnit.attributes && Object.keys(selectedUnit.attributes).length > 0
            ? { selectedAttributes: selectedUnit.attributes }
            : {}),
        };
        const productLines = [...prev.filter((line) => line.productId === productId), nextLine];
        const constraints = getLineQuantityConstraints(
          product,
          nextLine,
          productLines,
          periodAvailability.reservedByProduct.get(product.id) || 0,
          periodAvailability.reservedByProductCombination,
          hasSelectedPeriod,
          getPeriodProductAvailability(product.id),
        );

        if (
          constraints.lineMaxQuantity !== null &&
          constraints.lineMaxQuantity <= 0 &&
          !options.allowUnavailable
        ) {
          return prev;
        }

        return [...prev, nextLine];
      });
      return;
    }

    const bookingAttributeAxes = product.bookingAttributeAxes || [];
    const supportsOptionLines = product.trackUnits && bookingAttributeAxes.length > 0;

    setSelectedProducts((prev) => {
      if (supportsOptionLines) {
        // Pre-select the variant when a single combination remains bookable.
        const availableCombinations = buildProductCombinations(
          product,
          periodAvailability.reservedByProductCombination,
          hasSelectedPeriod,
          getPeriodProductAvailability(product.id),
        ).filter((combination) => combination.availableQuantity > 0);
        const singleCombination =
          availableCombinations.length === 1 ? availableCombinations[0] : null;
        const preselectedAttributes =
          singleCombination && Object.keys(singleCombination.selectedAttributes || {}).length > 0
            ? singleCombination.selectedAttributes
            : undefined;

        const nextLine: SelectedProduct = {
          lineId: createLineId(),
          productId,
          quantity: 1,
          ...(preselectedAttributes ? { selectedAttributes: preselectedAttributes } : {}),
        };
        const productLines = [...prev.filter((line) => line.productId === productId), nextLine];
        const constraints = getLineQuantityConstraints(
          product,
          nextLine,
          productLines,
          periodAvailability.reservedByProduct.get(product.id) || 0,
          periodAvailability.reservedByProductCombination,
          hasSelectedPeriod,
          getPeriodProductAvailability(product.id),
        );
        if (
          constraints.lineMaxQuantity !== null &&
          constraints.lineMaxQuantity <= 0 &&
          !options.allowUnavailable
        ) {
          return prev;
        }

        return [...prev, nextLine];
      }

      const existingLine = prev.find((line) => line.productId === productId);
      if (!existingLine) {
        const nextLine: SelectedProduct = {
          lineId: createLineId(),
          productId,
          quantity: 1,
        };
        const constraints = getLineQuantityConstraints(
          product,
          nextLine,
          [nextLine],
          periodAvailability.reservedByProduct.get(product.id) || 0,
          periodAvailability.reservedByProductCombination,
          hasSelectedPeriod,
          getPeriodProductAvailability(product.id),
        );
        if (
          constraints.lineMaxQuantity !== null &&
          constraints.lineMaxQuantity <= 0 &&
          !options.allowUnavailable
        ) {
          return prev;
        }

        return [...prev, nextLine];
      }

      const productLines = prev.filter((line) => line.productId === productId);
      const constraints = getLineQuantityConstraints(
        product,
        existingLine,
        productLines,
        periodAvailability.reservedByProduct.get(product.id) || 0,
        periodAvailability.reservedByProductCombination,
        hasSelectedPeriod,
        getPeriodProductAvailability(product.id),
      );
      const nextQuantity = options.allowUnavailable
        ? existingLine.quantity + 1
        : constraints.lineMaxQuantity === null
          ? existingLine.quantity + 1
          : Math.min(
              existingLine.quantity + 1,
              Math.max(existingLine.quantity, constraints.lineMaxQuantity),
            );

      return prev.map((line) => {
        if (line.lineId !== existingLine.lineId) {
          return line;
        }

        return {
          ...line,
          quantity: nextQuantity,
        };
      });
    });
  };

  const addBundle = (bundle: ReservationProductBundle) => {
    for (const item of bundle.items) {
      for (let i = 0; i < item.quantity; i += 1) {
        addProduct(item.productId, { allowUnavailable: true });
      }
    }
    toastManager.add({
      title: `Dodano zestaw „${bundle.name}”`,
      type: "success",
    });
  };

  // Prefill from query params (e.g. drag-to-create on the product timeline):
  // ?startDate=<ISO>&endDate=<ISO>&productId=<id>
  const didPrefillRef = useRef(false);
  useEffect(() => {
    if (didPrefillRef.current) return;
    didPrefillRef.current = true;

    const parseDateParam = (key: string): Date | null => {
      const value = searchParams.get(key);
      if (!value) return null;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? null : date;
    };

    const startDate = parseDateParam("startDate");
    const endDate = parseDateParam("endDate");
    if (startDate && endDate && startDate < endDate) {
      form.setFieldValue("startDate", startDate);
      form.setFieldValue("endDate", endDate);
    }

    const productId = searchParams.get("productId");
    if (productId && products.some((product) => product.id === productId)) {
      addProduct(productId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateQuantity = (lineId: string, delta: number) => {
    setSelectedProducts((prev) => {
      const currentLine = prev.find((line) => line.lineId === lineId);
      if (!currentLine) {
        return prev;
      }

      if (delta < 0 && currentLine.quantity + delta <= 0) {
        return prev.filter((line) => line.lineId !== lineId);
      }

      const product = products.find((item) => item.id === currentLine.productId);
      if (!product) {
        return prev;
      }

      const productLines = prev.filter((line) => line.productId === currentLine.productId);
      const constraints = getLineQuantityConstraints(
        product,
        currentLine,
        productLines,
        periodAvailability.reservedByProduct.get(product.id) || 0,
        periodAvailability.reservedByProductCombination,
        hasSelectedPeriod,
        getPeriodProductAvailability(product.id),
      );
      const nextQuantity =
        constraints.lineMaxQuantity === null
          ? Math.max(1, currentLine.quantity + delta)
          : Math.max(
              1,
              Math.min(currentLine.quantity + delta, Math.max(1, constraints.lineMaxQuantity)),
            );

      if (nextQuantity === currentLine.quantity) {
        return prev;
      }

      return prev.map((line) => {
        if (line.lineId !== lineId) {
          return line;
        }

        return {
          ...line,
          quantity: nextQuantity,
        };
      });
    });
  };

  const updateSelectedAttributes = (lineId: string, axisKey: string, value: string | undefined) => {
    setSelectedProducts((prev) => {
      const currentLine = prev.find((line) => line.lineId === lineId);
      if (!currentLine) {
        return prev;
      }

      const product = products.find((item) => item.id === currentLine.productId);
      if (!product) {
        return prev;
      }

      const nextAttributes: UnitAttributes = {
        ...currentLine.selectedAttributes,
      };

      if (!value || value === "__none__") {
        delete nextAttributes[axisKey];
      } else {
        nextAttributes[axisKey] = value;
      }

      const nextLine: SelectedProduct = {
        ...currentLine,
        selectedAttributes: Object.keys(nextAttributes).length > 0 ? nextAttributes : undefined,
      };

      const productLines = prev
        .filter((line) => line.productId === currentLine.productId)
        .map((line) => (line.lineId === lineId ? nextLine : line));
      const constraints = getLineQuantityConstraints(
        product,
        nextLine,
        productLines,
        periodAvailability.reservedByProduct.get(product.id) || 0,
        periodAvailability.reservedByProductCombination,
        hasSelectedPeriod,
        getPeriodProductAvailability(product.id),
      );
      const nextQuantity =
        constraints.lineMaxQuantity === null
          ? nextLine.quantity
          : Math.min(nextLine.quantity, constraints.lineMaxQuantity);

      const normalizedLine: SelectedProduct =
        nextQuantity > 0
          ? {
              ...nextLine,
              quantity: Math.max(1, nextQuantity),
            }
          : {
              ...nextLine,
              quantity: 0,
            };

      return prev
        .map((line) => (line.lineId === lineId ? normalizedLine : line))
        .filter((line) => line.quantity > 0);
    });
  };

  const removeSelectedProductLine = (lineId: string) => {
    setSelectedProducts((prev) => prev.filter((line) => line.lineId !== lineId));
    setSelectedProductLineIds((prev) => {
      const next = new Set(prev);
      next.delete(lineId);
      return next;
    });
  };

  // Custom item management
  const resetCustomItemForm = () => {
    setCustomItemForm({
      name: "",
      description: "",
      unitPrice: "",
      totalPrice: "",
      deposit: "",
      quantity: "1",
      pricingMode: "day",
    });
  };

  const customItemDuration =
    watchStartDate && watchEndDate
      ? calculateDurationForMode(watchStartDate, watchEndDate, customItemForm.pricingMode)
      : 0;

  // Calculate unit price from total price
  const calculateUnitPriceFromTotal = (totalPrice: string, qty: string) => {
    const total = parseFloat(totalPrice);
    const quantity = parseInt(qty) || 1;
    if (isNaN(total) || total <= 0 || customItemDuration <= 0) return "";
    return (total / (quantity * customItemDuration)).toFixed(2);
  };

  // Calculate total price from unit price
  const calculateTotalFromUnitPrice = (unitPrice: string, qty: string) => {
    const unit = parseFloat(unitPrice);
    const quantity = parseInt(qty) || 1;
    if (isNaN(unit) || unit <= 0 || customItemDuration <= 0) return "";
    return (unit * quantity * customItemDuration).toFixed(2);
  };

  // Handle unit price change
  const handleUnitPriceChange = (value: string) => {
    const quantity = customItemForm.quantity;
    setCustomItemForm({
      ...customItemForm,
      unitPrice: value,
      totalPrice: calculateTotalFromUnitPrice(value, quantity),
    });
  };

  // Handle total price change
  const handleTotalPriceChange = (value: string) => {
    const quantity = customItemForm.quantity;
    setCustomItemForm({
      ...customItemForm,
      totalPrice: value,
      unitPrice: calculateUnitPriceFromTotal(value, quantity),
    });
  };

  // Handle quantity change for custom item form
  const handleCustomItemQuantityChange = (value: string) => {
    if (priceInputMode === "total") {
      // Recalculate unit price based on total
      setCustomItemForm({
        ...customItemForm,
        quantity: value,
        unitPrice: calculateUnitPriceFromTotal(customItemForm.totalPrice, value),
      });
    } else {
      // Recalculate total based on unit price
      setCustomItemForm({
        ...customItemForm,
        quantity: value,
        totalPrice: calculateTotalFromUnitPrice(customItemForm.unitPrice, value),
      });
    }
  };

  const handleAddCustomItem = () => {
    let unitPrice: number;

    if (priceInputMode === "total") {
      // Calculate unit price from total
      const totalPrice = parseFloat(customItemForm.totalPrice);
      const quantity = parseInt(customItemForm.quantity) || 1;
      if (isNaN(totalPrice) || totalPrice <= 0) {
        toastManager.add({
          title: t("customItem.priceRequired"),
          type: "error",
        });
        return;
      }
      if (customItemDuration <= 0) {
        toastManager.add({
          title: t("customItem.selectPeriodFirst"),
          type: "error",
        });
        return;
      }
      unitPrice = totalPrice / (quantity * customItemDuration);
    } else {
      unitPrice = parseFloat(customItemForm.unitPrice);
      if (isNaN(unitPrice) || unitPrice <= 0) {
        toastManager.add({
          title: t("customItem.priceRequired"),
          type: "error",
        });
        return;
      }
    }

    const deposit = parseFloat(customItemForm.deposit) || 0;
    const quantity = parseInt(customItemForm.quantity) || 1;

    if (!customItemForm.name.trim()) {
      toastManager.add({ title: t("customItem.nameRequired"), type: "error" });
      return;
    }

    const newItem: CustomItem = {
      id: `custom-${Date.now()}`,
      name: customItemForm.name.trim(),
      description: customItemForm.description.trim(),
      unitPrice,
      deposit,
      quantity,
      pricingMode: customItemForm.pricingMode,
      basePeriodMinutes: pricingModeToBasePeriodMinutes(customItemForm.pricingMode),
    };

    setCustomItems([...customItems, newItem]);
    resetCustomItemForm();
    setShowCustomItemDialog(false);
    toastManager.add({ title: t("customItem.added"), type: "success" });
  };

  const updateCustomItemQuantity = (id: string, delta: number) => {
    setCustomItems(
      customItems
        .map((item) => {
          if (item.id === id) {
            const newQuantity = item.quantity + delta;
            return newQuantity > 0 ? { ...item, quantity: newQuantity } : null;
          }
          return item;
        })
        .filter(Boolean) as CustomItem[],
    );
  };

  const removeCustomItem = (id: string) => {
    setCustomItems(customItems.filter((item) => item.id !== id));
  };

  // Price override functions
  const roundCurrency = (value: number) => Math.round(value * 100) / 100;

  const priceOverrideDivisor = priceOverrideDialog.duration * priceOverrideDialog.quantity;

  const resolveOverrideUnitPrice = (state: typeof priceOverrideDialog): number | null => {
    if (state.value == null) return null;
    if (state.mode === "unit") return state.value;
    if (state.mode === "total") {
      const divisor = state.duration * state.quantity;
      return divisor > 0 ? state.value / divisor : state.value;
    }
    return state.currentPrice * (1 - state.value / 100);
  };

  const resolvedOverrideUnitPrice = resolveOverrideUnitPrice(priceOverrideDialog);

  const openPriceOverrideDialog = (
    lineId: string,
    calculatedPrice: number,
    currentPrice: number,
    pricingMode: PricingMode,
    duration: number,
    quantity: number,
  ) => {
    const existingOverride = selectedProducts.find((line) => line.lineId === lineId)?.priceOverride;
    setPriceOverrideDialog({
      isOpen: true,
      lineId,
      calculatedPrice,
      currentPrice,
      pricingMode,
      duration,
      quantity: Math.max(1, quantity),
      mode: "unit",
      value: roundCurrency(existingOverride ? existingOverride.unitPrice : calculatedPrice),
    });
  };

  const setPriceOverrideMode = (mode: PriceOverrideMode) => {
    setPriceOverrideDialog((current) => {
      if (mode === current.mode) return current;

      const divisor = current.duration * current.quantity;
      const unitPrice = resolveOverrideUnitPrice(current) ?? current.currentPrice;
      const value =
        mode === "unit"
          ? roundCurrency(unitPrice)
          : mode === "total"
            ? roundCurrency(unitPrice * divisor)
            : current.currentPrice > 0
              ? roundCurrency((1 - unitPrice / current.currentPrice) * 100)
              : 0;

      return { ...current, mode, value };
    });
  };

  const resetPriceOverride = () => {
    setPriceOverrideDialog((current) => ({
      ...current,
      mode: "unit",
      value: roundCurrency(current.calculatedPrice),
    }));
  };

  const closePriceOverrideDialog = () => {
    setPriceOverrideDialog({
      isOpen: false,
      lineId: null,
      calculatedPrice: 0,
      currentPrice: 0,
      pricingMode: "day",
      duration: 0,
      quantity: 1,
      mode: "unit",
      value: null,
    });
  };

  const updateSelectedPriceOverrides = (
    updates: Map<
      string,
      {
        unitPrice?: number;
        bulkDiscountBaseUnitPrice?: number;
        bulkDiscountPercent?: number;
        clearBulkDiscount?: boolean;
        clear?: boolean;
      }
    >,
  ) => {
    setSelectedProducts((prev) =>
      prev.map((line) => {
        const update = updates.get(line.lineId);
        if (!update) {
          return line;
        }

        if (update.clear) {
          const nextLine = { ...line };
          delete nextLine.priceOverride;
          delete nextLine.bulkDiscountBaseUnitPrice;
          delete nextLine.bulkDiscountPercent;
          return nextLine;
        }

        if (update.unitPrice == null) {
          return line;
        }

        const nextLine: SelectedProduct = {
          ...line,
          priceOverride: { unitPrice: update.unitPrice },
        };
        if (update.clearBulkDiscount) {
          delete nextLine.bulkDiscountBaseUnitPrice;
          delete nextLine.bulkDiscountPercent;
        } else if (update.bulkDiscountBaseUnitPrice != null) {
          nextLine.bulkDiscountBaseUnitPrice = update.bulkDiscountBaseUnitPrice;
          if (update.bulkDiscountPercent != null) {
            nextLine.bulkDiscountPercent = update.bulkDiscountPercent;
          }
        } else {
          delete nextLine.bulkDiscountBaseUnitPrice;
          delete nextLine.bulkDiscountPercent;
        }
        return nextLine;
      }),
    );
  };

  const applyPriceOverride = () => {
    if (!priceOverrideDialog.lineId) return;

    const unitPrice = resolvedOverrideUnitPrice;
    if (unitPrice == null || Number.isNaN(unitPrice) || unitPrice < 0) {
      toastManager.add({ title: t("customItem.priceRequired"), type: "error" });
      return;
    }

    const product = selectedProducts.find(
      (line) => line.lineId === priceOverrideDialog.lineId,
    )?.productId;
    const isResetPrice =
      !products.find((candidate) => candidate.id === product)?.priceNegotiable &&
      Math.abs(unitPrice - priceOverrideDialog.calculatedPrice) < 0.01;
    updateSelectedPriceOverrides(
      new Map([[priceOverrideDialog.lineId, isResetPrice ? { clear: true } : { unitPrice }]]),
    );

    toastManager.add({
      title: t("priceOverride.priceUpdated"),
      type: "success",
    });
    closePriceOverrideDialog();
  };

  const toggleProductLineSelection = (lineId: string, selected: boolean) => {
    setSelectedProductLineIds((prev) => {
      const next = new Set(prev);
      if (selected) {
        next.add(lineId);
      } else {
        next.delete(lineId);
      }
      return next;
    });
  };

  const toggleAllProductLines = () => {
    const areAllSelected =
      selectedProducts.length > 0 &&
      selectedProducts.every((line) => selectedProductLineIds.has(line.lineId));
    setSelectedProductLineIds(
      areAllSelected ? new Set() : new Set(selectedProducts.map((line) => line.lineId)),
    );
  };

  const closeBulkDiscountDialog = () =>
    setBulkDiscountDialog({ isOpen: false, percentage: null, mode: "apply" });

  const removeSelectedBulkDiscounts = () => {
    const updates = new Map<
      string,
      {
        unitPrice?: number;
        bulkDiscountBaseUnitPrice?: number;
        bulkDiscountPercent?: number;
        clearBulkDiscount?: boolean;
        clear?: boolean;
      }
    >();

    for (const line of selectedDiscountedBulkDiscountLines) {
      const baseUnitPrice = line.bulkDiscountBaseUnitPrice;
      const selectedProduct = selectedProducts.find((item) => item.lineId === line.lineId);
      const product = selectedProduct
        ? products.find((item) => item.id === selectedProduct.productId)
        : undefined;
      if (baseUnitPrice == null || !selectedProduct || !product) {
        continue;
      }

      const pricing = getProductPricingDetails(product, selectedProduct);
      updates.set(
        line.lineId,
        Math.abs(baseUnitPrice - pricing.calculatedPrice) < 0.01
          ? { clear: true }
          : { unitPrice: baseUnitPrice, clearBulkDiscount: true },
      );
    }

    if (updates.size === 0) {
      return;
    }

    updateSelectedPriceOverrides(updates);
    toastManager.add({ title: t("bulkDiscount.removed"), type: "success" });
  };

  const editSelectedBulkDiscounts = () => {
    if (commonSelectedBulkDiscountPercentage == null) {
      return;
    }

    setBulkDiscountDialog({
      isOpen: true,
      percentage: commonSelectedBulkDiscountPercentage,
      mode: "edit",
    });
  };

  const applyBulkDiscount = () => {
    const percentage = bulkDiscountDialog.percentage;
    if (!isValidBulkDiscountPercentage(percentage)) {
      toastManager.add({ title: t("bulkDiscount.invalidPercent"), type: "error" });
      return;
    }

    if (bulkDiscountPreview.length === 0) {
      toastManager.add({ title: t("bulkDiscount.noSelectedItems"), type: "error" });
      return;
    }

    const updates = new Map(
      bulkDiscountPreview.map((line) => [
        line.lineId,
        {
          unitPrice: line.finalUnitPrice,
          bulkDiscountBaseUnitPrice: line.bulkDiscountBaseUnitPrice ?? line.currentUnitPrice,
          bulkDiscountPercent: percentage,
        },
      ]),
    );
    updateSelectedPriceOverrides(updates);
    toastManager.add({ title: t("bulkDiscount.applied"), type: "success" });
    closeBulkDiscountDialog();
  };

  const clearStepFieldError = (name: StepFieldName) => {
    form.setFieldMeta(name, (prev) => ({
      ...prev,
      errorMap: {
        ...prev?.errorMap,
        onSubmit: undefined,
      },
    }));
  };

  const getPricingUnitLabel = useCallback(
    (mode: PricingMode) => {
      if (mode === "hour") return t("perHour");
      if (mode === "week") return t("perWeek");
      return t("perDay");
    },
    [t],
  );

  const effectiveDeposit = depositOverride ?? deposit;
  const total = subtotal + tulipInsuranceAmount + delivery.totalFee - globalDiscountAmount;
  const durationLabel = useReservationDurationLabel(detailedDuration, duration);

  const recapItemLines = useMemo(
    () =>
      buildRecapItemLines({
        selectedProducts,
        customItems,
        products,
        getProductPricingDetails,
        getCustomItemTotal,
      }),
    [customItems, getCustomItemTotal, getProductPricingDetails, products, selectedProducts],
  );

  const recapOutboundLeg = isDeliveryEnabled
    ? buildRecapDeliveryLeg({
        method: delivery.outboundMethod,
        locationId: delivery.pickupLocationId,
        address: delivery.outboundAddress,
        fee: delivery.outboundFee,
        locations: storeLocations,
      })
    : null;
  const recapReturnLeg = isDeliveryEnabled
    ? buildRecapDeliveryLeg({
        method: delivery.returnMethod,
        locationId: delivery.returnLocationId,
        address: delivery.returnAddress,
        fee: delivery.returnFee,
        locations: storeLocations,
      })
    : null;

  const handleConfirmDrawerSubmit = async () => {
    const value = pendingSubmitValuesRef.current;
    if (!value) return;

    sendAsQuoteRef.current = confirmDrawer.asQuote;
    setConfirmDrawer((current) => ({ ...current, isOpen: false }));

    if (!confirmDrawer.asQuote) {
      setEmailConfirmDialog({ isOpen: true, values: value });
      return;
    }

    await submitManualReservation(value);
  };

  return (
    <>
      <form.AppForm>
        <form.Form className="space-y-6">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            <div className="min-w-0 flex-1 space-y-6">
              <div id="section-customer" className="scroll-mt-8">
                <NewReservationStepCustomer
                  form={form as unknown as NewReservationFormComponentApi}
                  customers={allCustomers}
                  clearStepFieldError={clearStepFieldError}
                  getFieldErrorMessage={getFieldErrorMessage}
                  onCustomerCreated={handleCustomerCreated}
                />
              </div>

              <div id="section-period" className="scroll-mt-8">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Calendar className="h-5 w-5" />
                      {t("period")}
                    </CardTitle>
                    <CardDescription>{t("periodStepDescription")}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-8">
                    {!watchHasNoEndTime && (
                      <>
                    {/* 1. Okres rezerwacji (kalendarz i wycena) */}
                    <div className="space-y-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold">Okres rezerwacji</h3>
                          <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                            Wyświetlany w kalendarzu i wyceniany
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Główny termin rezerwacji widoczny w kalendarzu oraz brany pod uwagę przy
                          obliczaniu ceny i dostępności.
                        </p>
                      </div>

                      <div className="grid gap-6 sm:grid-cols-2">
                        <form.AppField name="startDate">
                          {(field) => {
                            const timeSlots = getTimeSlotsForDate(field.state.value);
                            return (
                              <field.ReservationDatePicker
                                id="reservation-start-date"
                                label={t("startDate")}
                                minTime={timeSlots.minTime}
                                maxTime={timeSlots.maxTime}
                                timezone={timezone}
                                onChange={() => clearStepFieldError("startDate")}
                                defaultTime={defaultTimeSlot}
                                range={{
                                  role: "start",
                                  otherValue: watchEndDate,
                                  onOtherChange: (date) => {
                                    form.setFieldValue("endDate", date);
                                    clearStepFieldError("endDate");
                                  },
                                }}
                              />
                            );
                          }}
                        </form.AppField>
                        <form.AppField name="endDate">
                          {(field) => {
                            const timeSlots = getTimeSlotsForDate(field.state.value);
                            return (
                              <field.ReservationDatePicker
                                id="reservation-end-date"
                                label={t("endDate")}
                                minTime={timeSlots.minTime}
                                maxTime={timeSlots.maxTime}
                                timezone={timezone}
                                referenceDate={watchStartDate}
                                open={endDatePickerOpen}
                                onOpenChange={setEndDatePickerOpen}
                                onChange={() => clearStepFieldError("endDate")}
                                defaultTime={defaultTimeSlot}
                                range={{
                                  role: "end",
                                  otherValue: watchStartDate,
                                  onOtherChange: (date) => {
                                    form.setFieldValue("startDate", date);
                                    clearStepFieldError("startDate");
                                  },
                                }}
                              />
                            );
                          }}
                        </form.AppField>
                      </div>

                      {watchStartDate && watchEndDate && duration > 0 && (
                        <div className="mt-4 space-y-2.5">
                          <div className="bg-card relative flex items-center justify-between gap-3 rounded-xl border px-4 py-3 sm:gap-4">
                            <div className="min-w-0">
                              <p className="text-xs font-medium tabular-nums">
                                {formatStoreDate(
                                  watchStartDate,
                                  timezone,
                                  "d MMM yyyy",
                                  formatLocale,
                                )}
                              </p>
                              <p className="text-muted-foreground text-[11px] tabular-nums">
                                {formatStoreDate(watchStartDate, timezone, "HH:mm", formatLocale)}
                              </p>
                            </div>

                            {detailedDuration && (
                              <span className="bg-card max-w-20 shrink-0 rounded-full border px-2 py-0.5 text-center text-[11px] leading-tight font-semibold text-balance tabular-nums sm:hidden">
                                {[
                                  detailedDuration.days > 0 &&
                                    `${detailedDuration.days} ${tCommon("dayUnit", { count: detailedDuration.days })}`,
                                  detailedDuration.hours > 0 && `${detailedDuration.hours}h`,
                                  detailedDuration.minutes > 0 && `${detailedDuration.minutes} min`,
                                ]
                                  .filter(Boolean)
                                  .join(" · ") || `0 min`}
                              </span>
                            )}

                            <div className="relative hidden h-3 flex-1 items-center justify-between sm:flex">
                              <div className="timeline-dash-flow absolute inset-x-0 top-1/2 h-px -translate-y-1/2" />
                              <div className="relative h-2 w-2 shrink-0">
                                <span className="bg-primary timeline-dot-pulse absolute inset-0 rounded-full" />
                                <span className="bg-primary ring-primary/15 relative block h-2 w-2 rounded-full ring-[3px]" />
                              </div>
                              <div className="relative h-2 w-2 shrink-0">
                                <span className="bg-primary timeline-dot-pulse absolute inset-0 rounded-full [animation-delay:1.2s]" />
                                <span className="bg-primary ring-primary/15 relative block h-2 w-2 rounded-full ring-[3px]" />
                              </div>
                              {detailedDuration && (
                                <span className="bg-card absolute top-1/2 left-1/2 max-w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border px-2 py-0.5 text-center text-[11px] leading-tight font-semibold text-balance tabular-nums">
                                  {[
                                    detailedDuration.days > 0 &&
                                      `${detailedDuration.days} ${tCommon("dayUnit", { count: detailedDuration.days })}`,
                                    detailedDuration.hours > 0 && `${detailedDuration.hours}h`,
                                    detailedDuration.minutes > 0 &&
                                      `${detailedDuration.minutes} min`,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ") || `0 min`}
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 text-right">
                              <p className="text-xs font-medium tabular-nums">
                                {formatStoreDate(
                                  watchEndDate,
                                  timezone,
                                  "d MMM yyyy",
                                  formatLocale,
                                )}
                              </p>
                              <p className="text-muted-foreground text-[11px] tabular-nums">
                                {formatStoreDate(watchEndDate, timezone, "HH:mm", formatLocale)}
                              </p>
                            </div>
                          </div>

                          {periodWarnings.length > 0 && (
                            <div className="space-y-1.5">
                              {periodWarnings.map((warning, index) => (
                                <div
                                  key={`${warning.type}-${warning.field}-${index}`}
                                  className="bg-warning/10 flex items-start gap-2.5 rounded-lg px-3 py-2"
                                >
                                  <AlertTriangle className="text-warning mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  <div className="min-w-0 space-y-0.5">
                                    <p className="text-foreground text-xs font-medium">
                                      {warning.message}
                                    </p>
                                    {warning.details && (
                                      <p className="text-muted-foreground text-[11px]">
                                        {warning.details}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              ))}
                              <p className="text-muted-foreground flex items-center gap-1.5 px-1 pt-1 text-[11px]">
                                <ShieldCheckIcon className="h-3 w-3" />
                                {t("warnings.canContinue")}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 2. Okres produkcji (opcjonalny, informacja wewnętrzna) */}
                    <div className="space-y-4 rounded-xl border border-dashed bg-muted/20 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold">Okres produkcji</h3>
                            <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                              Opcjonalne · Informacja wewnętrzna
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Informacja wewnętrzna o godzinach zdjęć/produkcji. Nie jest brana pod
                            uwagę przy wycenie ani blokadzie w kalendarzu.
                          </p>
                        </div>
                        {(watchProductionStartDate || watchProductionEndDate) && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground"
                            onClick={() => {
                              form.setFieldValue("productionStartDate", undefined);
                              form.setFieldValue("productionEndDate", undefined);
                            }}
                          >
                            Wyczyść
                          </Button>
                        )}
                      </div>

                      <div className="grid gap-6 sm:grid-cols-2">
                        <form.AppField name="productionStartDate">
                          {(field) => {
                            const timeSlots = getTimeSlotsForDate(field.state.value);
                            return (
                              <field.ReservationDatePicker
                                id="production-start-date"
                                label="Początek produkcji (opcjonalnie)"
                                minTime={timeSlots.minTime}
                                maxTime={timeSlots.maxTime}
                                timezone={timezone}
                                defaultTime={defaultTimeSlot}
                                range={{
                                  role: "start",
                                  otherValue: watchProductionEndDate,
                                  onOtherChange: (date) => {
                                    form.setFieldValue("productionEndDate", date);
                                  },
                                }}
                              />
                            );
                          }}
                        </form.AppField>
                        <form.AppField name="productionEndDate">
                          {(field) => {
                            const timeSlots = getTimeSlotsForDate(field.state.value);
                            return (
                              <field.ReservationDatePicker
                                id="production-end-date"
                                label="Koniec produkcji (opcjonalnie)"
                                minTime={timeSlots.minTime}
                                maxTime={timeSlots.maxTime}
                                timezone={timezone}
                                referenceDate={watchProductionStartDate ?? watchStartDate}
                                open={productionEndDatePickerOpen}
                                onOpenChange={setProductionEndDatePickerOpen}
                                defaultTime={defaultTimeSlot}
                                range={{
                                  role: "end",
                                  otherValue: watchProductionStartDate,
                                  onOtherChange: (date) => {
                                    form.setFieldValue("productionStartDate", date);
                                  },
                                }}
                              />
                            );
                          }}
                        </form.AppField>
                      </div>
                    </div>
                      </>
                    )}
                    {watchHasNoEndTime && (
                      <div className="space-y-4">
                        <div className="space-y-1">
                          <h3 className="text-sm font-semibold">{t("startDate")}</h3>
                          <p className="text-xs text-muted-foreground">{t("noEndTimeStartDateHint")}</p>
                        </div>
                        <form.AppField name="startDate">
                          {(field) => {
                            const timeSlots = getTimeSlotsForDate(field.state.value);
                            return (
                              <field.ReservationDatePicker
                                id="reservation-start-date"
                                label={t("startDate")}
                                minTime={timeSlots.minTime}
                                maxTime={timeSlots.maxTime}
                                timezone={timezone}
                                onChange={() => clearStepFieldError("startDate")}
                                defaultTime={defaultTimeSlot}
                              />
                            );
                          }}
                        </form.AppField>
                      </div>
                    )}
                    <div className="border-t pt-6">
                      <form.AppField name="hasNoEndTime">
                        {(field) => (
                          <field.Switch
                            label={t("noEndTimeLabel")}
                            description={t("noEndTimeDescription")}
                          />
                        )}
                      </form.AppField>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <div id="section-products" className="scroll-mt-8">
                <NewReservationStepProducts
                  products={products}
                  bundles={bundles}
                  selectedProducts={selectedProducts}
                  customItems={customItems}
                  tulipInsuranceMode={tulipInsuranceMode}
                  tulipInsuranceOptIn={tulipInsuranceOptIn}
                  tulipInsuranceAmount={tulipInsuranceAmount}
                  isTulipInsuranceQuoteLoading={isTulipInsuranceQuoteLoading}
                  tulipInsuranceQuoteErrorMessage={tulipInsuranceQuoteErrorMessage}
                  startDate={watchStartDate}
                  endDate={watchEndDate}
                  availabilityWarnings={availabilityWarnings}
                  periodAvailability={periodAvailability}
                  unitAvailabilityById={unitAvailabilityById}
                  hasSelectedPeriod={hasSelectedPeriod}
                  hasItems={hasItems}
                  subtotal={subtotal}
                  originalSubtotal={originalSubtotal}
                  totalSavings={totalSavings}
                  deposit={deposit}
                  selectedProductLineIds={selectedProductLineIds}
                  areAllProductLinesSelected={areAllProductLinesSelected}
                  areSomeProductLinesSelected={areSomeProductLinesSelected}
                  onToggleProductLineSelection={toggleProductLineSelection}
                  onToggleAllProductLines={toggleAllProductLines}
                  onOpenBulkDiscountDialog={() =>
                    setBulkDiscountDialog({ isOpen: true, percentage: null, mode: "apply" })
                  }
                  onRemoveSelectedBulkDiscounts={removeSelectedBulkDiscounts}
                  onEditSelectedBulkDiscounts={editSelectedBulkDiscounts}
                  hasSelectedBulkDiscounts={selectedDiscountedBulkDiscountLines.length > 0}
                  canEditSelectedBulkDiscounts={commonSelectedBulkDiscountPercentage != null}
                  addProduct={addProduct}
                  addBundle={addBundle}
                  updateQuantity={updateQuantity}
                  updateSelectedAttributes={updateSelectedAttributes}
                  removeSelectedProductLine={removeSelectedProductLine}
                  onOpenCustomItemDialog={() => setShowCustomItemDialog(true)}
                  updateCustomItemQuantity={updateCustomItemQuantity}
                  removeCustomItem={removeCustomItem}
                  onTulipInsuranceOptInChange={setTulipInsuranceOptIn}
                  openPriceOverrideDialog={openPriceOverrideDialog}
                  calculateDurationForMode={calculateDurationForMode}
                  getProductPricingDetails={getProductPricingDetails}
                  getCustomItemTotal={getCustomItemTotal}
                />
              </div>

              {isDeliveryEnabled && deliverySettings && (
                <div id="section-delivery" className="scroll-mt-8">
                  <NewReservationStepDelivery
                    deliverySettings={deliverySettings}
                    subtotal={subtotal + tulipInsuranceAmount}
                    currency="PLN"
                    storeAddress={storeAddress}
                    locations={storeLocations}
                    isDeliveryForced={delivery.isDeliveryForced}
                    isDeliveryIncluded={delivery.isDeliveryIncluded}
                    outboundMethod={delivery.outboundMethod}
                    pickupLocationId={delivery.pickupLocationId}
                    outboundAddress={delivery.outboundAddress}
                    outboundDistance={delivery.outboundDistance}
                    outboundFee={delivery.outboundFee}
                    outboundError={delivery.outboundError}
                    onOutboundMethodChange={delivery.handleOutboundMethodChange}
                    onPickupLocationChange={delivery.handlePickupLocationChange}
                    onOutboundAddressChange={delivery.handleOutboundAddressChange}
                    returnMethod={delivery.returnMethod}
                    returnLocationId={delivery.returnLocationId}
                    returnAddress={delivery.returnAddress}
                    returnDistance={delivery.returnDistance}
                    returnFee={delivery.returnFee}
                    returnError={delivery.returnError}
                    onReturnMethodChange={delivery.handleReturnMethodChange}
                    onReturnLocationChange={delivery.handleReturnLocationChange}
                    onReturnAddressChange={delivery.handleReturnAddressChange}
                    totalFee={delivery.totalFee}
                  />
                </div>
              )}

              <div id="section-notes" className="scroll-mt-8 space-y-4">
                <Card>
                  <CardContent className="p-4 sm:p-6">
                    <div className="space-y-2">
                      <Label htmlFor="reservation-internal-title">
                        {tReservation("edit.internalTitle")}
                        <span className="ml-1 text-muted-foreground">({tCommon("optional")})</span>
                      </Label>
                      <form.AppField name="internalTitle">
                        {(field) => (
                          <field.Input
                            id="reservation-internal-title"
                            placeholder={tReservation("edit.internalTitlePlaceholder")}
                            maxLength={255}
                          />
                        )}
                      </form.AppField>
                      <p className="text-xs text-muted-foreground">
                        {tReservation("edit.internalTitleHelp")}
                      </p>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>{t("internalNotes")}</CardTitle>
                    <CardDescription>{t("notesHint")}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <form.AppField name="internalNotes">
                      {(field) => (
                        <field.Textarea
                          placeholder={t("notesPlaceholder")}
                          className="min-h-30 resize-none"
                        />
                      )}
                    </form.AppField>
                  </CardContent>
                </Card>
              </div>
            </div>

            <aside className="w-full shrink-0 lg:sticky lg:top-16 lg:w-80 xl:w-88">
              <NewReservationSummaryPanel
                selectedCustomer={selectedCustomer}
                isNewCustomer={isNewCustomer}
                startDate={watchStartDate}
                endDate={watchEndDate}
                productionStartDate={watchProductionStartDate}
                productionEndDate={watchProductionEndDate}
                duration={duration}
                detailedDuration={detailedDuration}
                timezone={timezone}
                itemCount={selectedProducts.length + customItems.length}
                isDeliveryEnabled={isDeliveryEnabled}
                isDeliveryReady={delivery.canContinue}
                subtotal={subtotal + bulkDiscountAmount}
                bulkDiscountAmount={bulkDiscountAmount}
                tulipInsuranceAmount={tulipInsuranceAmount}
                isTulipInsuranceQuoteLoading={isTulipInsuranceQuoteLoading}
                deliveryFee={delivery.totalFee}
                deposit={deposit}
                discount={globalDiscount}
                discountAmount={globalDiscountAmount}
                onDiscountChange={setGlobalDiscount}
                depositOverride={depositOverride}
                onDepositOverrideChange={setDepositOverride}
                sendConfirmationEmail={sendConfirmationEmail}
                onSendConfirmationEmailChange={setSendConfirmationEmail}
                onNavigateToSection={scrollToSection}
              />
            </aside>
          </div>

          {/* Actions */}
          <StepActions>
            <div>
              {/* No cancel on the phone: the breadcrumb and the back gesture
                  already cover leaving — the bar is for the two real decisions.
                  The empty wrapper keeps justify-between pushing them right. */}
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="max-sm:hidden"
                onClick={() => {
                  const returnTo = searchParams.get("returnTo");
                  if (returnTo) {
                    router.push(getDashboardReservationBackHref(returnTo));
                  } else {
                    router.push("/dashboard/reservations");
                  }
                }}
              >
                {tCommon("cancel")}
              </Button>
            </div>

            {/* With the cancel gone on the phone, the two decisions share the
                whole bar — flex-1 with a zero basis splits it evenly. */}
            <div className="flex min-w-0 items-center gap-3 max-sm:flex-1 max-sm:gap-2">
              <Button
                type="submit"
                variant="outline"
                size="lg"
                isPending={isSaving && sendAsQuoteRef.current}
                disabled={isSaving}
                onClick={() => {
                  sendAsQuoteRef.current = true;
                }}
                className="max-sm:flex-1 max-sm:px-4"
              >
                <FileText data-slot="icon" className="max-sm:hidden" />
                {t("sendAsQuote")}
              </Button>
              <Button
                type="submit"
                size="lg"
                isPending={isSaving && !sendAsQuoteRef.current}
                disabled={isSaving}
                onClick={() => {
                  sendAsQuoteRef.current = false;
                }}
                className="max-sm:flex-1 max-sm:px-4"
              >
                <Check data-slot="icon" className="max-sm:hidden" />
                {t("create")}
              </Button>
            </div>
          </StepActions>
        </form.Form>
      </form.AppForm>

      <NewReservationConfirmDrawer
        open={confirmDrawer.isOpen}
        onOpenChange={(open) => setConfirmDrawer((current) => ({ ...current, isOpen: open }))}
        asQuote={confirmDrawer.asQuote}
        isSubmitting={isSaving}
        onConfirm={handleConfirmDrawerSubmit}
        customer={selectedCustomer}
        isNewCustomer={isNewCustomer}
        startDate={watchStartDate}
        endDate={watchEndDate}
        productionStartDate={watchProductionStartDate}
        productionEndDate={watchProductionEndDate}
        durationLabel={durationLabel}
        timezone={timezone}
        itemLines={recapItemLines}
        outboundLeg={recapOutboundLeg}
        returnLeg={recapReturnLeg}
        subtotal={subtotal + bulkDiscountAmount}
        tulipInsuranceAmount={tulipInsuranceAmount}
        deliveryFee={delivery.totalFee}
        discountAmount={globalDiscountAmount + bulkDiscountAmount}
        deposit={effectiveDeposit}
        total={total}
        willSendConfirmationEmail={confirmDrawer.asQuote || sendConfirmationEmail}
        periodWarnings={periodWarnings}
        availabilityWarnings={availabilityWarnings}
      />

      {/* Custom Item Dialog */}
      <Dialog open={showCustomItemDialog} onOpenChange={setShowCustomItemDialog}>
        <DialogPopup className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PenLine className="h-5 w-5" />
              {t("customItem.dialogTitle")}
            </DialogTitle>
            <DialogDescription>{t("customItem.dialogDescription")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="custom-name">{t("customItem.name")} *</Label>
                <Input
                  id="custom-name"
                  placeholder={t("customItem.namePlaceholder")}
                  value={customItemForm.name}
                  onChange={(e) =>
                    setCustomItemForm({
                      ...customItemForm,
                      name: e.target.value,
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="custom-description">{t("customItem.description")}</Label>
                <Textarea
                  id="custom-description"
                  placeholder={t("customItem.descriptionPlaceholder")}
                  value={customItemForm.description}
                  onChange={(e) =>
                    setCustomItemForm({
                      ...customItemForm,
                      description: e.target.value,
                    })
                  }
                  className="resize-none"
                  rows={2}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="custom-quantity">{t("customItem.quantity")}</Label>
                  <Input
                    id="custom-quantity"
                    type="number"
                    min="1"
                    value={customItemForm.quantity}
                    onChange={(e) => handleCustomItemQuantityChange(e.target.value)}
                    className="w-full"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="custom-deposit">{t("customItem.deposit")}</Label>
                  <div className="relative">
                    <Input
                      id="custom-deposit"
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={customItemForm.deposit}
                      onChange={(e) =>
                        setCustomItemForm({
                          ...customItemForm,
                          deposit: e.target.value,
                        })
                      }
                      className="pr-8"
                    />
                    <span className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 text-sm">
                      zł
                    </span>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="custom-pricing-mode">{t("customItem.pricingPeriod")}</Label>
                <Select
                  value={customItemForm.pricingMode}
                  onValueChange={(value) =>
                    setCustomItemForm({
                      ...customItemForm,
                      pricingMode: value as PricingMode,
                    })
                  }
                >
                  <SelectTrigger id="custom-pricing-mode">
                    <SelectValue>
                      {customItemForm.pricingMode === "hour" && t("perHour")}
                      {customItemForm.pricingMode === "day" && t("perDay")}
                      {customItemForm.pricingMode === "week" && "week"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hour" label={t("perHour")}>
                      {t("perHour")}
                    </SelectItem>
                    <SelectItem value="day" label={t("perDay")}>
                      {t("perDay")}
                    </SelectItem>
                    <SelectItem value="week" label="week">
                      week
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {customItemDuration > 0 && (
                <div className="bg-muted/30 space-y-3 rounded-lg border p-3">
                  <div className="text-muted-foreground flex items-center justify-between text-sm">
                    <span>{t("customItem.pricingPeriod")}</span>
                    <span className="text-foreground font-medium">
                      {customItemDuration}{" "}
                      {customItemForm.pricingMode === "hour"
                        ? "h"
                        : customItemForm.pricingMode === "week"
                          ? "sem"
                          : "j"}{" "}
                      × {customItemForm.quantity || 1} unité(s)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="custom-total" className="text-xs">
                        {t("customItem.totalPrice")} *
                      </Label>
                      <div className="relative">
                        <Input
                          id="custom-total"
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          value={customItemForm.totalPrice}
                          onChange={(e) => handleTotalPriceChange(e.target.value)}
                          onFocus={() => setPriceInputMode("total")}
                          className="pr-8"
                        />
                        <span className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 text-sm">
                          zł
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="custom-unit" className="text-xs">
                        {t("customItem.unitPrice")}
                      </Label>
                      <div className="relative">
                        <Input
                          id="custom-unit"
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          value={customItemForm.unitPrice}
                          onChange={(e) => handleUnitPriceChange(e.target.value)}
                          onFocus={() => setPriceInputMode("unit")}
                          className="pr-12"
                        />
                        <span className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 text-sm">
                          zł/
                          {customItemForm.pricingMode === "hour"
                            ? t("perHour")
                            : customItemForm.pricingMode === "week"
                              ? "week"
                              : t("perDay")}
                        </span>
                      </div>
                    </div>
                  </div>
                  {(Number(customItemForm.totalPrice) > 0 ||
                    Number(customItemForm.unitPrice) > 0) && (
                    <div className="flex items-start justify-between rounded-md border bg-background/80 px-3 py-2 text-xs">
                      <span className="text-muted-foreground">
                        Podgląd ceny pozycji (Netto / Brutto)
                      </span>
                      <NetGrossPrice amount={Number(customItemForm.totalPrice) || 0} size="sm" />
                    </div>
                  )}
                </div>
              )}
              {customItemDuration === 0 && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-600 dark:border-amber-800 dark:bg-amber-950/30">
                  {t("customItem.selectPeriodFirst")}
                </p>
              )}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                resetCustomItemForm();
                setShowCustomItemDialog(false);
              }}
            >
              {tCommon("cancel")}
            </Button>
            <Button type="button" onClick={handleAddCustomItem}>
              <Plus className="mr-1 h-4 w-4" />
              {t("customItem.addButton")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog
        open={bulkDiscountDialog.isOpen}
        onOpenChange={(open) => !open && closeBulkDiscountDialog()}
      >
        <DialogPopup className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Percent className="h-5 w-5" />
              {bulkDiscountDialog.mode === "edit"
                ? t("bulkDiscount.editTitle")
                : t("bulkDiscount.title")}
            </DialogTitle>
            <DialogDescription>{t("bulkDiscount.description")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="bulk-discount-percent">{t("bulkDiscount.percentLabel")}</Label>
                <InputPrice
                  value={bulkDiscountDialog.percentage ?? 0}
                  displayEmpty={bulkDiscountDialog.percentage == null}
                  onValueCommitted={(percentage) =>
                    setBulkDiscountDialog((current) => ({ ...current, percentage }))
                  }
                  onEmptyCommitted={() =>
                    setBulkDiscountDialog((current) => ({ ...current, percentage: null }))
                  }
                  suffix="%"
                  ariaLabel={t("bulkDiscount.percentLabel")}
                  aria-invalid={
                    bulkDiscountDialog.percentage != null &&
                    !isValidBulkDiscountPercentage(bulkDiscountDialog.percentage)
                  }
                  className="w-full"
                />
                {bulkDiscountDialog.percentage != null &&
                  !isValidBulkDiscountPercentage(bulkDiscountDialog.percentage) && (
                    <p className="text-destructive text-xs">{t("bulkDiscount.invalidPercent")}</p>
                  )}
              </div>

              <div className="max-h-80 space-y-3 overflow-y-auto">
                {bulkDiscountPreview.map((line) => (
                  <div key={line.lineId} className="space-y-2 rounded-lg border p-3">
                    <p className="text-sm font-medium">{line.name}</p>
                    <div className="grid gap-3 text-xs sm:grid-cols-3">
                      <div className="space-y-1">
                        <p className="text-muted-foreground">{t("bulkDiscount.beforePrice")}</p>
                        <NetGrossPrice amount={line.beforeAmount} align="left" size="sm" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-muted-foreground">{t("bulkDiscount.discountAmount")}</p>
                        <NetGrossPrice
                          amount={line.discountAmount}
                          prefix="-"
                          align="left"
                          size="sm"
                          netClassName="text-green-600"
                        />
                      </div>
                      <div className="space-y-1">
                        <p className="text-muted-foreground">{t("bulkDiscount.finalPrice")}</p>
                        <NetGrossPrice amount={line.finalAmount} align="left" size="sm" />
                      </div>
                    </div>
                  </div>
                ))}
                {bulkDiscountPreview.length === 0 && (
                  <p className="text-muted-foreground text-sm">
                    {t("bulkDiscount.noSelectedItems")}
                  </p>
                )}
              </div>
            </div>
          </DialogPanel>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={closeBulkDiscountDialog}>
              {tCommon("cancel")}
            </Button>
            <Button
              type="button"
              onClick={applyBulkDiscount}
              disabled={!isValidBulkDiscountPercentage(bulkDiscountDialog.percentage)}
            >
              {t("bulkDiscount.apply")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Price Override Dialog */}
      <Dialog
        open={priceOverrideDialog.isOpen}
        onOpenChange={(open) => !open && closePriceOverrideDialog()}
      >
        <DialogPopup className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PenLine className="h-5 w-5" />
              {t("priceOverride.dialogTitle")}
            </DialogTitle>
            <DialogDescription>{t("priceOverride.dialogDescription")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-4">
              {/* Display calculated price for reference */}
              <div className="bg-muted/50 rounded-lg p-3">
                <div className="flex items-start justify-between text-sm">
                  <span className="text-muted-foreground">
                    {t("priceOverride.calculatedPrice")}
                  </span>
                  <NetGrossPrice
                    amount={priceOverrideDialog.calculatedPrice}
                    suffix={`/${getPricingUnitLabel(priceOverrideDialog.pricingMode)}`}
                  />
                </div>
              </div>

              {/* Edit mode: unit price, total for the period, or discount % */}
              <Tabs
                value={priceOverrideDialog.mode}
                onValueChange={(value) => setPriceOverrideMode(value as PriceOverrideMode)}
              >
                <TabsList className="w-full *:flex-1">
                  <TabsTrigger value="unit">{t("priceOverride.modeUnit")}</TabsTrigger>
                  <TabsTrigger value="total">{t("priceOverride.modeTotal")}</TabsTrigger>
                  <TabsTrigger value="percent">{t("priceOverride.modePercent")}</TabsTrigger>
                </TabsList>
              </Tabs>

              {/* Value input */}
              <div className="space-y-2">
                <Label htmlFor="override-price">{t("priceOverride.newPrice")} *</Label>
                <InputPrice
                  value={priceOverrideDialog.value ?? 0}
                  displayEmpty={priceOverrideDialog.value == null}
                  onValueCommitted={(value) =>
                    setPriceOverrideDialog((current) => ({ ...current, value }))
                  }
                  onEmptyCommitted={() =>
                    setPriceOverrideDialog((current) => ({ ...current, value: null }))
                  }
                  placeholder={t("priceOverride.newPricePlaceholder")}
                  suffix={
                    priceOverrideDialog.mode === "unit"
                      ? `zł/${getPricingUnitLabel(priceOverrideDialog.pricingMode)}`
                      : priceOverrideDialog.mode === "total"
                        ? "zł"
                        : "%"
                  }
                  ariaLabel={t("priceOverride.newPrice")}
                  className="w-full"
                />
              </div>

              {/* Live preview: resulting unit price + total, delta vs calculated */}
              {resolvedOverrideUnitPrice != null && priceOverrideDialog.duration > 0 && (
                <div className="space-y-2 rounded-lg border p-3 text-sm">
                  <div className="flex items-start justify-between">
                    <span className="text-muted-foreground">
                      {t("priceOverride.resultingUnitPrice")}
                    </span>
                    <NetGrossPrice
                      amount={resolvedOverrideUnitPrice}
                      suffix={`/${getPricingUnitLabel(priceOverrideDialog.pricingMode)}`}
                    />
                  </div>
                  <div className="flex items-start justify-between">
                    <span className="text-muted-foreground">
                      {t("priceOverride.totalForPeriod")}
                    </span>
                    <NetGrossPrice amount={resolvedOverrideUnitPrice * priceOverrideDivisor} />
                  </div>
                  {Math.abs(resolvedOverrideUnitPrice - priceOverrideDialog.currentPrice) >=
                    0.005 && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">
                        vs.{" "}
                        {formatCurrency(priceOverrideDialog.currentPrice * priceOverrideDivisor)}
                      </span>
                      <span
                        className={cn(
                          resolvedOverrideUnitPrice < priceOverrideDialog.currentPrice
                            ? "text-green-600"
                            : "text-orange-600",
                        )}
                      >
                        {resolvedOverrideUnitPrice < priceOverrideDialog.currentPrice ? "-" : "+"}
                        {formatCurrency(
                          Math.abs(resolvedOverrideUnitPrice - priceOverrideDialog.currentPrice) *
                            priceOverrideDivisor,
                        )}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </DialogPanel>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={resetPriceOverride}
              className="sm:mr-auto"
            >
              {t("priceOverride.reset")}
            </Button>
            <Button type="button" variant="outline" onClick={closePriceOverrideDialog}>
              {tCommon("cancel")}
            </Button>
            <Button type="button" onClick={applyPriceOverride}>
              {t("priceOverride.apply")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog
        open={overbookingDialog.isOpen}
        onOpenChange={(open) =>
          setOverbookingDialog((current) => ({
            ...current,
            isOpen: open,
          }))
        }
      >
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="text-destructive h-5 w-5" />
              {t("overbooking.title")}
            </DialogTitle>
            <DialogDescription>{t("overbooking.description")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-2">
              {overbookingDialog.shortfalls.map((shortfall) => (
                <div
                  key={`${shortfall.productId}:${shortfall.combinationKey || "product"}`}
                  className="rounded-md border p-3"
                >
                  <p className="text-sm font-medium">{shortfall.productName}</p>
                  {shortfall.combinationKey && (
                    <p className="text-muted-foreground mt-1 text-xs">
                      {t("overbooking.combination", {
                        combination: shortfall.combinationKey,
                      })}
                    </p>
                  )}
                  <p className="text-muted-foreground mt-1 text-sm">
                    {t("overbooking.shortfall", {
                      requested: shortfall.requested,
                      available: shortfall.available,
                    })}
                  </p>
                </div>
              ))}
            </div>
          </DialogPanel>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOverbookingDialog({ isOpen: false, shortfalls: [] })}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              isPending={isSaving}
              onClick={async () => {
                posthog.capture(productAnalyticsEvents.dashboardReservationOverbookingConfirmed, {
                  ...dashboardReservationAnalyticsBaseProperties,
                  shortfall_count: overbookingDialog.shortfalls.length,
                  source: openReplaySource,
                });
                setOverbookingDialog({ isOpen: false, shortfalls: [] });
                await submitManualReservation(watchedValues, {
                  allowOverbooking: true,
                });
              }}
            >
              {t("overbooking.createAnyway")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Confirmation Email Decision Popup */}
      <Dialog
        open={emailConfirmDialog.isOpen}
        onOpenChange={(open) => {
          if (!open && !isSaving) {
            setEmailConfirmDialog((current) => ({ ...current, isOpen: false }));
          }
        }}
      >
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5 text-primary" />
              Czy wysłać potwierdzenie rezerwacji do klienta?
            </DialogTitle>
            <DialogDescription>
              Wybierz, czy po utworzeniu rezerwacji system ma automatycznie wysłać powiadomienie
              e-mail do klienta.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-3 text-sm">
              {selectedCustomer?.email ? (
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Adresat powiadomienia</p>
                  <p className="font-medium text-foreground">
                    {[selectedCustomer.firstName, selectedCustomer.lastName]
                      .filter(Boolean)
                      .join(" ") || selectedCustomer.companyName}{" "}
                    <span className="text-muted-foreground">({selectedCustomer.email})</span>
                  </p>
                </div>
              ) : (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div className="space-y-0.5">
                    <p className="font-semibold text-foreground">
                      Wybrany klient nie posiada skonfigurowanego adresu e-mail
                    </p>
                    <p className="text-muted-foreground">
                      Rezerwacja może zostać utworzona wyłącznie bez wysyłania powiadomienia e-mail.
                    </p>
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3">
                <div className="flex items-start gap-2.5">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div className="space-y-1">
                    <p className="font-semibold text-foreground">
                      Wysłanie powiadomienia do klienta
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Klient natychmiast otrzyma wiadomość e-mail z potwierdzeniem utworzenia
                      rezerwacji, szczegółami terminu, listą zarezerwowanych pozycji oraz
                      podsumowaniem kosztów.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div className="space-y-1">
                    <p className="font-semibold text-foreground">
                      Ostrzeżenie: konsekwencje braku wysyłki powiadomienia
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Jeśli wybierzesz opcję <strong>„Utwórz bez powiadomienia”</strong>, klient{" "}
                      <strong>nie otrzyma żadnego e-maila</strong> o utworzeniu zamówienia ani linku
                      do podglądu rezerwacji. Będziesz musiał poinformować klienta o rezerwacji
                      samodzielnie lub wysłać potwierdzenie ręcznie w późniejszym terminie.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </DialogPanel>
          <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              disabled={isSaving}
              onClick={() => setEmailConfirmDialog({ isOpen: false, values: null })}
            >
              {tCommon("cancel")}
            </Button>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                isPending={isSaving && !sendConfirmationEmail}
                disabled={isSaving}
                onClick={async () => {
                  const targetValues = emailConfirmDialog.values ?? watchedValues;
                  setSendConfirmationEmail(false);
                  setEmailConfirmDialog({ isOpen: false, values: null });
                  await submitManualReservation(targetValues, {
                    sendConfirmationEmail: false,
                  });
                }}
              >
                <MailX data-slot="icon" />
                Utwórz bez powiadomienia
              </Button>
              {Boolean(selectedCustomer?.email) && (
                <Button
                  type="button"
                  isPending={isSaving && sendConfirmationEmail}
                  disabled={isSaving}
                  onClick={async () => {
                    const targetValues = emailConfirmDialog.values ?? watchedValues;
                    setSendConfirmationEmail(true);
                    setEmailConfirmDialog({ isOpen: false, values: null });
                    await submitManualReservation(targetValues, {
                      sendConfirmationEmail: true,
                    });
                  }}
                >
                  <Mail data-slot="icon" />
                  Wyślij potwierdzenie i utwórz
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}

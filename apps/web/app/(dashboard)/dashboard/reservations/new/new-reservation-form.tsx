"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import { useRouter, useSearchParams } from "next/navigation";

import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";
import { z } from "zod";

import type { CapacityShortfall } from "@louez/api/contracts/reservations";
import type { PricingMode, UnitAttributes } from "@louez/types";
import { Alert, AlertDescription, AlertTitle, toastManager } from "@louez/ui";
import { Button } from "@louez/ui";
import { InputPrice, StepActions, Tabs, TabsList, TabsTrigger } from "@louez/ui";
import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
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
import {
  cn,
  formatCurrency,
  resolveReservationBilledWindow,
  shouldApplyPickupDayUnbilled,
  toStoreTime,
} from "@louez/utils";

import { NewReservationPartnerCard } from "@/components/dashboard/partners/new-reservation-partner-card";
import { ReservationGateDialog } from "@/components/dashboard/reservation-gate-dialog";
import { ReservationOverbookingDialog } from "@/components/dashboard/reservation-overbooking-dialog";
import { isReservationGateRefusal } from "@/lib/billing/reservation-gate-error";
import { isInsufficientCapacityResult } from "@/lib/reservations/util.insufficient-capacity";
import { invalidateManualCreationQuotes, invalidateReservationList } from "@/lib/orpc/invalidation";
import { trackOpenReplayEvent } from "@/lib/openreplay/client";
import { openReplayEvents } from "@/lib/openreplay/events";
import { apiErrorDetails } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { partnersMutations } from "@/lib/queries/partners.queries";
import { reservationsQueries } from "@/lib/queries/reservations.queries";
import {
  dashboardReservationAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";

import { useAppForm } from "@/hooks/form/form";
import { useLeaveGuard } from "@/hooks/use-leave-guard";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useHideMobileTabBar } from "@/hooks/use-mobile-tab-bar-hidden";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { useStoreCurrency, useStoreTimezone } from "@/contexts/store-context";

import { NewReservationConfirmDrawer } from "./components/new-reservation-confirm-drawer";
import { NewReservationCustomItemDialog } from "./components/new-reservation-custom-item-dialog";
import {
  firstBookableHalfHour,
  quickDurationEnd,
  ReservationPeriodFields,
} from "./components/new-reservation-period-fields";
import { ReservationBlock, ReservationFold } from "./components/new-reservation-section";
import { NewReservationStepCustomer } from "./components/new-reservation-step-customer";
import { NewReservationStepDelivery } from "./components/new-reservation-step-delivery";
import { NewReservationStepProducts } from "./components/new-reservation-step-products";
import type { NewReservationTulipInsurance } from "./components/new-reservation-tulip-insurance";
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
import { useTulipLineInsurance } from "./hooks/use-tulip-line-insurance";
import {
  type ReservationQuickDuration,
  useReservationFormAnalytics,
} from "./hooks/use-reservation-form-analytics";
import type {
  Customer,
  CustomItem,
  NewReservationFormComponentApi,
  NewReservationFormProps,
  NewReservationFormValues,
  SelectedProduct,
  StepFieldName,
} from "./types";
import { buildRecapDeliveryLeg, buildRecapItemLines } from "./utils/recap-lines";
import { creationTotals } from "./utils/creation-totals";
import type { CustomItemValues } from "./utils/custom-item-form";
import { creationPickupDayUnbilled } from "./utils/pickup-day-unbilled";
import {
  insuredQuoteItems,
  newReservationInsuranceDefault,
  tulipInsuranceDisplay,
} from "./utils/tulip-line-insurance";
import { buildProductCombinations, getLineQuantityConstraints } from "./utils/variant-lines";
import { createManualReservationSchema } from "./validation";

function createLineId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `line_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

type PriceOverrideMode = "unit" | "total" | "percent";

/** The values a refused creation's message holds, such as the store's maximum distance. */
const errorParamsSchema = z.record(z.string(), z.union([z.string(), z.number()]));

export function NewReservationForm({
  onReservationCreated,
  openReplaySource,
  customers,
  products,
  tulipInsuranceMode,
  devTulipQuote,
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
  taxSettings,
  currency,
  pricedAt,
  pickupDayUnbilledRule = null,
}: NewReservationFormProps & { onReservationCreated: () => void }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const timezone = useStoreTimezone();
  const storeCurrency = useStoreCurrency();
  // The amounts on screen read in the reservation's currency, else the store's.
  const displayCurrency = currency ?? storeCurrency;
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const tValidation = useTranslations("validation");
  const posthog = usePostHog();
  // On the phone the action bar below is the only bar: the tab bar steps aside.
  useHideMobileTabBar();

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

  // Default time for new date selections: the store's time rounded up to the next 30min slot
  const defaultTimeSlot = useMemo(() => {
    const [hours, minutes] = toStoreTime(new Date(), timezone).split(":").map(Number);
    const totalMinutes = hours * 60 + minutes;
    const rounded = Math.ceil(totalMinutes / 30) * 30;
    const h = Math.floor(rounded / 60);
    const m = rounded % 60;
    if (h >= 24) return "23:30";
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
  }, [timezone]);

  const [createdCustomers, setCreatedCustomers] = useState<Customer[]>([]);
  // A new customer typed in the page: created by its own button, or by the
  // reservation's buttons just before the reservation.
  const [gateDialogOpen, setGateDialogOpen] = useState(false);
  const [selectedProducts, setSelectedProducts] = useState<SelectedProduct[]>([]);
  const [customItems, setCustomItems] = useState<CustomItem[]>([]);
  // Each opening is a new session, which the dialog is keyed by: it starts from
  // the item edited, or empty.
  const [customItemDialog, setCustomItemDialog] = useState<{
    open: boolean;
    item: CustomItem | null;
    session: number;
  }>({ open: false, item: null, session: 0 });
  const [sendConfirmationEmail, setSendConfirmationEmail] = useState(true);
  const [globalDiscount, setGlobalDiscount] = useState<{
    mode: "amount" | "percent";
    value: number | null;
  }>({ mode: "amount", value: null });
  const [depositOverride, setDepositOverride] = useState<number | null>(null);
  const sendAsQuoteRef = useRef(false);
  // Tulip insurance, product by product (piste A), or all at once.
  const tulipInsurance = useTulipLineInsurance({
    mode: tulipInsuranceMode,
    defaultOptIn: newReservationInsuranceDefault(tulipInsuranceMode),
    products,
    selectedProducts,
  });
  const [overbookingDialog, setOverbookingDialog] = useState<{
    isOpen: boolean;
    shortfalls: CapacityShortfall[];
  }>({
    isOpen: false,
    shortfalls: [],
  });

  // Below `lg` the summary column stacks under every section: the amounts are
  // out of sight when its buttons are pressed — matches the `lg:flex-row`
  // switch on the layout below.
  const isSummaryBelowFold = useMediaQuery("(max-width: 1023px)");
  const quoteStockHintId = useId();
  const [confirmDrawer, setConfirmDrawer] = useState<{ isOpen: boolean; asQuote: boolean }>({
    isOpen: false,
    asQuote: false,
  });
  const pendingSubmitValuesRef = useRef<NewReservationFormValues | null>(null);

  // Price override dialog state. The admin can express the new price as a
  // unit price, a total for the period, or a discount percentage — all three
  // resolve to the same stored unit price.
  const [priceOverrideDialog, setPriceOverrideDialog] = useState<{
    isOpen: boolean;
    /** The product's lines the discount applies to, each with its own calculated price. */
    lines: Array<{ lineId: string; calculatedPrice: number }>;
    currentPrice: number;
    pricingMode: PricingMode;
    duration: number;
    quantity: number;
    mode: PriceOverrideMode;
    value: number | null;
    /** How the line's price is reached, as its product card says it. */
    note: string | null;
  }>({
    isOpen: false,
    lines: [],
    currentPrice: 0,
    pricingMode: "day",
    duration: 0,
    quantity: 1,
    mode: "unit",
    value: null,
    note: null,
  });

  // Liens partenaires: the partner who sent this customer, credited once it is created.
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const creditPartnerMutation = useMutation(partnersMutations.setForReservation());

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
        return tErrors(
          error.message.replace("errors.", ""),
          errorParamsSchema.safeParse(apiErrorDetails(error)).data,
        );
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
    const section = document.getElementById(`section-${sectionId}`);
    if (!section) return;
    section.scrollIntoView({ behavior: "smooth", block: "start" });
    // The first control of the section takes the focus, without a second jump.
    section
      .querySelector<HTMLElement>(
        "input:not([type=hidden]):not(:disabled), button:not(:disabled), textarea, [tabindex]:not([tabindex='-1'])",
      )
      ?.focus({ preventScroll: true });
  };

  const getSectionErrorMessage = (sectionId: ReservationSectionId) => {
    switch (sectionId) {
      case "customer":
        return t("selectCustomerError");
      case "period":
        return isPeriodReversed ? tErrors("endDateBeforeStart") : t("selectDatesError");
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

    if (delivery.isDeliveryEnabled && !delivery.canContinue) {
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
    options: { allowOverbooking?: boolean } = {},
  ) => {
    if (!value.startDate || !value.endDate) {
      toastManager.add({ title: t("selectDatesError"), type: "error" });
      return;
    }

    try {
      const result = await createReservationMutation.mutateAsync({
        payload: {
          customerId: value.customerId,
          startDate: value.startDate,
          endDate: value.endDate,
          // Each line says whether Tulip covers it (its product's choice).
          items: selectedProducts.map((line) =>
            tulipInsuranceMode === "no_public"
              ? line
              : { ...line, tulipInsured: tulipInsurance.isInsured(line.productId) },
          ),
          customItems: customItems.map((item) => ({
            name: item.name,
            description: item.description,
            unitPrice: item.unitPrice,
            deposit: item.deposit,
            quantity: item.quantity,
            pricingMode: item.pricingMode,
            pricingKind: item.pricingKind,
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
            // Past the maximum distance, accepted by the owner: the fee they set.
            beyondRangeFee: delivery.beyondRangeFee,
          },
          internalNotes: value.internalNotes || undefined,
          discountAmount:
            globalDiscountAmount > 0 ? Math.round(globalDiscountAmount * 100) / 100 : undefined,
          depositOverride: depositOverride ?? undefined,
          tulipInsuranceOptIn: tulipInsurance.insuredProductIds.length > 0,
          sendConfirmationEmail: sendAsQuoteRef.current ? true : sendConfirmationEmail,
          sendAsQuote: sendAsQuoteRef.current,
          allowOverbooking: options.allowOverbooking,
          pickupDayUnbilled: pickupDayUnbilledChoice,
          // What the person confirms: the server refuses a creation whose total differs.
          expectedTotal: totals.total,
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

      // Says who was written to, so the call can end on it.
      const recipient = selectedCustomer?.email;
      toastManager.add({
        title: sendAsQuoteRef.current
          ? recipient
            ? t("quoteSentTo", { email: recipient })
            : t("quoteSent")
          : sendConfirmationEmail && recipient
            ? t("reservationCreatedEmailSent", { email: recipient })
            : t("reservationCreated"),
        type: "success",
      });
      if (partnerId && result.reservationId) {
        // The reservation exists either way; a failed credit is set again from its page.
        await creditPartnerMutation
          .mutateAsync({ reservationId: result.reservationId, partnerId })
          .catch(() => toastManager.add({ title: t("partnerNotCredited"), type: "warning" }));
      }
      analytics.submitted(
        sendAsQuoteRef.current ? "quote" : "reservation",
        selectedProducts.length + customItems.length,
        createdCustomers.some((customer) => customer.id === value.customerId),
      );
      onReservationCreated();
      // On the reservation (or the quote) just made: its page holds what comes
      // next, the payment, the contract, the hand-over. The list without an id.
      router.replace(
        result.reservationId
          ? `/dashboard/reservations/${result.reservationId}`
          : "/dashboard/reservations",
      );
    } catch (error) {
      posthog.capture(productAnalyticsEvents.dashboardReservationCreationFailed, {
        ...dashboardReservationAnalyticsBaseProperties,
        error_code: error instanceof Error ? error.message : "unknown",
        source: openReplaySource,
      });
      if (isReservationGateRefusal(error)) {
        setGateDialogOpen(true);
        return;
      }
      // A price, a rate, the display mode, the insurer's premium or a route
      // changed while the form was open: what it prices from is read again,
      // the page and the outside quotes alike, and it shows the total the
      // next attempt is compared with.
      if (error instanceof Error && error.message === "errors.reservationChangedMeanwhile") {
        router.refresh();
        void invalidateManualCreationQuotes(queryClient).then(delivery.remeasure);
      }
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

  // "Nouvelle réservation" from a customer's page (?customerId=): that customer,
  // chosen from the start. One the page did not load (a test customer) is
  // fetched below; an id this store does not have is dropped then.
  const [prefilledCustomerId] = useState(() => searchParams.get("customerId")?.trim() ?? "");

  const form = useAppForm({
    defaultValues: {
      customerId: prefilledCustomerId,
      startDate: undefined as Date | undefined,
      endDate: undefined as Date | undefined,
      internalNotes: "",
      pickupDayUnbilled: null as boolean | null,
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
      // the user back into the form. A quote leaves for the customer: it is
      // read over at every width; a reservation only where the summary is
      // out of sight.
      if (isSummaryBelowFold || sendAsQuoteRef.current) {
        pendingSubmitValuesRef.current = value;
        setConfirmDrawer({ isOpen: true, asQuote: sendAsQuoteRef.current });
        return;
      }

      await submitManualReservation(value);
    },
  });

  const watchCustomerId = useStore(form.store, (s) => s.values.customerId);
  const watchStartDate = useStore(form.store, (s) => s.values.startDate as Date | undefined);
  const watchEndDate = useStore(form.store, (s) => s.values.endDate as Date | undefined);
  const watchPickupDayUnbilled = useStore(form.store, (s) => s.values.pickupDayUnbilled);
  const watchedValues = useStore(form.store, (s) => s.values as NewReservationFormValues);
  const isSaving = createReservationMutation.isPending;

  // Customers created from the picker are live in DB but absent from the server-rendered list,
  // and so are the ones chosen by id that the page did not load (fetched below).
  const [fetchedCustomers, setFetchedCustomers] = useState<Customer[]>([]);
  // Creating a customer refreshes the page, whose list then holds it too:
  // each customer is listed once, as first found.
  const allCustomers = useMemo(() => {
    const seen = new Set<string>();
    return [...createdCustomers, ...fetchedCustomers, ...customers].filter((customer) => {
      if (seen.has(customer.id)) return false;
      seen.add(customer.id);
      return true;
    });
  }, [createdCustomers, fetchedCustomers, customers]);
  const selectedCustomer = allCustomers.find((c) => c.id === watchCustomerId);
  const isNewCustomer = createdCustomers.some((c) => c.id === watchCustomerId);

  const handleCustomerCreated = (customer: Customer) => {
    analytics.customerModeChosen("new");
    setCreatedCustomers((prev) => [customer, ...prev]);
    form.setFieldValue("customerId", customer.id);
    clearStepFieldError("customerId");
  };

  // A customer chosen by id that the page's list lacks (a test customer, one
  // created meanwhile in another tab): fetched, so it reads and books like
  // any other. One the store does not have leaves the choice empty.
  const ensureCustomerLoaded = async (customerId: string) => {
    if (allCustomers.some((customer) => customer.id === customerId)) return;
    try {
      const customer = await queryClient.fetchQuery(
        orpc.dashboard.customers.get.queryOptions({ input: { id: customerId } }),
      );
      setFetchedCustomers((current) =>
        current.some((entry) => entry.id === customer.id) ? current : [...current, customer],
      );
    } catch {
      if (form.getFieldValue("customerId") === customerId) {
        form.setFieldValue("customerId", "");
      }
    }
  };

  const handleExistingCustomerChosen = (customerId: string) => {
    form.setFieldValue("customerId", customerId);
    clearStepFieldError("customerId");
    void ensureCustomerLoaded(customerId);
  };

  // The prefilled customer, once: fetched when the page did not load it.
  const prefilledCustomerCheckedRef = useRef(false);
  useEffect(() => {
    if (prefilledCustomerCheckedRef.current || !prefilledCustomerId) return;
    prefilledCustomerCheckedRef.current = true;
    void ensureCustomerLoaded(prefilledCustomerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, [prefilledCustomerId]);

  const hasSelectedPeriod = Boolean(watchStartDate && watchEndDate);
  const availabilityProductIds = useMemo(() => products.map((product) => product.id), [products]);
  const manualAvailabilityQuery = useQuery({
    ...reservationsQueries.availability({
      startDate: watchStartDate?.toISOString() ?? "",
      endDate: watchEndDate?.toISOString() ?? "",
      productIds: availabilityProductIds,
    }),
    enabled: hasSelectedPeriod,
    staleTime: 30_000,
  });
  const serviceAvailability =
    manualAvailabilityQuery.data && !manualAvailabilityQuery.isError
      ? manualAvailabilityQuery.data.products
      : undefined;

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

  // The pickup day billed or not: as set by hand, else as the store's rule
  // decides for these dates. Offered only where it changes a price: a return
  // on a later day than the pickup, and a line priced per day or longer.
  const pickupDayUnbilledWindow =
    watchStartDate && watchEndDate
      ? resolveReservationBilledWindow({
          start: watchStartDate,
          end: watchEndDate,
          timezone,
          pickupDayUnbilled: true,
          products: [
            ...selectedProducts.flatMap((line) =>
              products.filter((product) => product.id === line.productId),
            ),
            ...customItems,
          ].map(({ pricingKind, pricingMode, basePeriodMinutes }) => ({
            pricingKind,
            pricingMode,
            basePeriodMinutes: basePeriodMinutes ?? null,
          })),
        })
      : null;
  const pickupDayUnbilledByRule = Boolean(
    watchStartDate &&
    watchEndDate &&
    shouldApplyPickupDayUnbilled({
      start: watchStartDate,
      end: watchEndDate,
      timezone,
      rule: pickupDayUnbilledRule,
    }),
  );
  const { shown: pickupDayUnbilled, sent: pickupDayUnbilledChoice } = creationPickupDayUnbilled({
    offered: pickupDayUnbilledWindow !== null,
    chosen: watchPickupDayUnbilled,
    byRule: pickupDayUnbilledByRule,
  });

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
    pricedAt,
    selectedProducts,
    customItems,
    products,
    pickupDayUnbilled,
  });

  const effectiveTulipInsuranceOptInForPreview = tulipInsurance.insuredProductIds.length > 0;
  // Tulip quotes the insured products' lines only.
  const tulipInsuranceQuoteItems = useMemo(
    () => insuredQuoteItems(selectedProducts, tulipInsurance.isInsured),
    [selectedProducts, tulipInsurance.isInsured],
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

    // Without a customer yet, the server estimates with the store as the renter.
    return {
      startDate: watchStartDate.toISOString(),
      endDate: watchEndDate.toISOString(),
      tulipInsuranceOptIn: true,
      items: tulipInsuranceQuoteItems,
      customerId: watchCustomerId?.trim() ? watchCustomerId : undefined,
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
    enabled: tulipInsuranceQuoteRequest !== null && !devTulipQuote,
    staleTime: Infinity,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
  const isTulipInsuranceQuoteLoading =
    !devTulipQuote &&
    tulipInsuranceQuoteRequest !== null &&
    (tulipInsuranceQuoteQuery.isLoading ||
      (tulipInsuranceQuoteQuery.isFetching && !tulipInsuranceQuoteQuery.data));
  // In development, a scenario may simulate the quote (components/dev).
  const simulatedTulipQuote =
    devTulipQuote && tulipInsuranceQuoteRequest ? devTulipQuote(tulipInsuranceQuoteItems) : null;
  const tulipInsuranceQuotePreview = simulatedTulipQuote
    ? { ...simulatedTulipQuote, appliedOptIn: true, quoteError: null }
    : tulipInsuranceQuoteQuery.data;
  const isTulipInsuranceApplied =
    effectiveTulipInsuranceOptInForPreview && tulipInsuranceQuotePreview?.appliedOptIn === true;
  // Included: the store bears the premium, the customer pays nothing for it.
  const isTulipInsuranceIncluded =
    isTulipInsuranceApplied && tulipInsuranceQuotePreview.inclusionEnabled === true;
  const tulipInsuranceAmount =
    isTulipInsuranceApplied && !isTulipInsuranceIncluded && tulipInsuranceQuotePreview.amount > 0
      ? tulipInsuranceQuotePreview.amount
      : 0;
  const tulipInsuranceQuoteErrorKey =
    !simulatedTulipQuote && tulipInsuranceQuoteQuery.isError
      ? "errors.tulipQuoteFailed"
      : (tulipInsuranceQuotePreview?.quoteError ?? null);
  const tulipInsuranceQuoteErrorMessage = tulipInsuranceQuoteErrorKey
    ? tErrors(tulipInsuranceQuoteErrorKey.replace("errors.", ""))
    : null;
  // What the insurance reads as, under the lines and in the summary.
  const tulipInsuranceState = tulipInsuranceDisplay({
    insuredCount: tulipInsurance.insuredProductIds.length,
    hasCustomer: Boolean(watchCustomerId?.trim()),
    isLoading: isTulipInsuranceQuoteLoading,
    inclusionEnabled: isTulipInsuranceIncluded,
    amount: tulipInsuranceAmount,
    needsCustomer: tulipInsuranceQuoteErrorKey === "errors.customerRequired",
  });

  // Every selected product, its delivery mode as the catalog read it.
  const deliveryProducts = useMemo(
    () =>
      selectedProducts.flatMap((line) => {
        const product = products.find((item) => item.id === line.productId);
        return product
          ? [{ id: product.id, name: product.name, deliveryMode: product.deliveryMode }]
          : [];
      }),
    [products, selectedProducts],
  );
  const delivery = useNewReservationDelivery({
    deliverySettings,
    storeLatitude,
    storeLongitude,
    subtotal: subtotal + tulipInsuranceAmount,
    products: deliveryProducts,
  });

  // What the recap counts and what a reservation needs: a customer, the
  // period, at least one item, and the delivery when the store offers it.
  // The buttons stay usable: pressed too early, they say what is missing and
  // lead to it (handleInvalidSections), as in production.
  const itemCount =
    selectedProducts.reduce((sum, line) => sum + line.quantity, 0) +
    customItems.reduce((sum, item) => sum + item.quantity, 0);
  // Dates the wrong way round (or equal): said under the fields.
  const isPeriodReversed = Boolean(
    watchStartDate && watchEndDate && watchEndDate.getTime() <= watchStartDate.getTime(),
  );
  const hasCustomer = Boolean(selectedCustomer);
  const isReady =
    hasCustomer &&
    Boolean(watchStartDate && watchEndDate) &&
    !isPeriodReversed &&
    itemCount > 0 &&
    (!delivery.isDeliveryEnabled || delivery.canContinue);

  // Until it is complete, the first piece still missing is said under them,
  // in the section order and with the words the sections use.
  const missingMessage = !hasCustomer
    ? t("selectCustomerError")
    : !(watchStartDate && watchEndDate)
      ? t("selectDatesError")
      : isPeriodReversed
        ? tErrors("endDateBeforeStart")
        : itemCount === 0
          ? t("addItemError")
          : delivery.isDeliveryEnabled && !delivery.canContinue
            ? t("deliveryHasError")
            : null;

  // A customer picked, a date or an item set: leaving asks first. A customer
  // prefilled from their page alone is not work to lose.
  const isFormDirty = useStore(form.store, (s) => s.isDirty);
  const { guard, dialog: leaveGuardDialog } = useLeaveGuard(isFormDirty || itemCount > 0);

  const isWorkStarted = isFormDirty || itemCount > 0;
  const isWorkStartedRef = useRef(isWorkStarted);
  isWorkStartedRef.current = isWorkStarted;
  const analytics = useReservationFormAnalytics({
    source: openReplaySource,
    isDirty: () => isWorkStartedRef.current,
  });

  // The insurance as the products' chips and the summary's control use it.
  const insuranceControl: NewReservationTulipInsurance = {
    canChoose: tulipInsurance.canChoose,
    insurableCount: tulipInsurance.insurableProductIds.length,
    isInsured: tulipInsurance.isInsured,
    onToggle: (productId) => {
      const insured = tulipInsurance.toggle(productId);
      analytics.insuranceChanged(
        insured ? "product_on" : "product_off",
        tulipInsurance.insuredProductIds.length + (insured ? 1 : -1),
        tulipInsurance.insurableProductIds.length,
      );
    },
    onSetAll: (insured) => {
      tulipInsurance.setAll(insured);
      analytics.insuranceChanged(
        insured ? "all_on" : "all_off",
        insured ? tulipInsurance.insurableProductIds.length : 0,
        tulipInsurance.insurableProductIds.length,
      );
    },
    display: tulipInsuranceState,
    quoteErrorMessage: tulipInsuranceQuoteErrorMessage,
  };

  // An existing customer picked (from the search, or as the e-mail's owner).
  useEffect(() => {
    if (watchCustomerId && !createdCustomers.some((customer) => customer.id === watchCustomerId)) {
      analytics.customerModeChosen("existing");
    }
  }, [analytics, createdCustomers, watchCustomerId]);

  const applyQuickDuration = (id: ReservationQuickDuration) => {
    const start = watchStartDate ?? firstBookableHalfHour(advanceNoticeMinutes);
    form.setFieldValue("startDate", start);
    form.setFieldValue("endDate", quickDurationEnd(start, id));
    clearStepFieldError("startDate");
    clearStepFieldError("endDate");
    analytics.quickDurationUsed(id);
  };

  /** Create or send as a quote: the button says which; the form sends it. */
  const handleDecision = (asQuote: boolean) => {
    sendAsQuoteRef.current = asQuote;
  };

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

  const addProduct = (productId: string, options: { allowUnavailable?: boolean } = {}) => {
    const product = products.find((item) => item.id === productId);
    if (!product) {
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
    analytics.quantityChanged(delta);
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
  };

  // Custom item management
  const openCustomItemDialog = (item: CustomItem | null) => {
    setCustomItemDialog((current) => ({ open: true, item, session: current.session + 1 }));
  };

  const saveCustomItem = (values: CustomItemValues) => {
    const editedId = customItemDialog.item?.id;
    if (editedId) {
      setCustomItems((current) =>
        current.map((item) => (item.id === editedId ? { ...values, id: editedId } : item)),
      );
      toastManager.add({ title: t("customItem.updated"), type: "success" });
    } else {
      setCustomItems((current) => [...current, { ...values, id: createLineId() }]);
      toastManager.add({ title: t("customItem.added"), type: "success" });
    }
    setCustomItemDialog((current) => ({ ...current, open: false }));
  };

  const updateCustomItemQuantity = (id: string, delta: number) => {
    analytics.quantityChanged(delta);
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
    // The calculated price, shown rounded, stays exact: 171,50 € over 3 days
    // is 57,1666… a day, not 57,17 € (171,51 €), so the dialog and the line agree.
    if (state.mode === "unit") {
      return state.value === roundCurrency(state.currentPrice) ? state.currentPrice : state.value;
    }
    if (state.mode === "total") {
      const divisor = state.duration * state.quantity;
      return divisor > 0 ? state.value / divisor : state.value;
    }
    return state.currentPrice * (1 - state.value / 100);
  };

  const resolvedOverrideUnitPrice = resolveOverrideUnitPrice(priceOverrideDialog);

  // A product's discount, from its "Ajouter une remise": it opens on the
  // percentage and applies to every line (size) of the product.
  const openPriceOverrideDialog = (
    lines: Array<{ lineId: string; calculatedPrice: number }>,
    pricingMode: PricingMode,
    duration: number,
    quantity: number,
    pricingNote?: string,
  ) => {
    const calculatedPrice = lines[0]?.calculatedPrice ?? 0;
    const existingOverride = selectedProducts.find(
      (line) => line.lineId === lines[0]?.lineId,
    )?.priceOverride;
    setPriceOverrideDialog({
      isOpen: true,
      lines,
      currentPrice: calculatedPrice,
      pricingMode,
      duration,
      quantity: Math.max(1, quantity),
      mode: "percent",
      value:
        existingOverride && calculatedPrice > 0
          ? roundCurrency((1 - existingOverride.unitPrice / calculatedPrice) * 100)
          : 0,
      note: pricingNote ?? null,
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
      value:
        current.mode === "unit"
          ? roundCurrency(current.currentPrice)
          : current.mode === "total"
            ? roundCurrency(current.currentPrice * current.duration * current.quantity)
            : 0,
    }));
  };

  const closePriceOverrideDialog = () => {
    setPriceOverrideDialog({
      isOpen: false,
      lines: [],
      currentPrice: 0,
      pricingMode: "day",
      duration: 0,
      quantity: 1,
      mode: "unit",
      value: null,
      note: null,
    });
  };

  const applyPriceOverride = () => {
    if (priceOverrideDialog.lines.length === 0) return;

    const unitPrice = resolvedOverrideUnitPrice;
    if (unitPrice == null || Number.isNaN(unitPrice) || unitPrice < 0) {
      toastManager.add({ title: t("customItem.priceRequired"), type: "error" });
      return;
    }

    // Each line keeps the same share of its own calculated price.
    const ratio =
      priceOverrideDialog.currentPrice > 0 ? unitPrice / priceOverrideDialog.currentPrice : null;
    const calculatedByLine = new Map(
      priceOverrideDialog.lines.map((entry) => [entry.lineId, entry.calculatedPrice]),
    );

    setSelectedProducts((prev) =>
      prev.map((line) => {
        const calculatedPrice = calculatedByLine.get(line.lineId);
        if (calculatedPrice === undefined) return line;

        const lineUnitPrice = ratio === null ? unitPrice : calculatedPrice * ratio;
        // Removing the override when the price matches the calculated one.
        if (Math.abs(lineUnitPrice - calculatedPrice) < 0.01) {
          const nextLine = { ...line };
          delete nextLine.priceOverride;
          return nextLine;
        }
        return { ...line, priceOverride: { unitPrice: lineUnitPrice } };
      }),
    );

    toastManager.add({
      title: t("priceOverride.priceUpdated"),
      type: "success",
    });
    closePriceOverrideDialog();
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
      if (mode === "hour") return tCommon("hourUnit", { count: 1 });
      if (mode === "week") return tCommon("weekUnit", { count: 1 });
      return tCommon("dayUnit", { count: 1 });
    },
    [tCommon],
  );

  const effectiveDeposit = depositOverride ?? deposit;
  // The total the creation writes: the tax engine, as the server computes it (slice 10).
  const totals = creationTotals({
    productLines: selectedProducts.flatMap((line) => {
      const product = products.find((item) => item.id === line.productId);
      if (!product) return [];
      const pricing = getProductPricingDetails(product, line);
      return [
        {
          subtotal: pricing.lineSubtotal,
          unitPrice: pricing.lineUnitPrice,
          typed: pricing.hasPriceOverride,
          taxSettings: product.taxSettings ?? null,
        },
      ];
    }),
    customLines: customItems.map((item) => ({
      subtotal: getCustomItemTotal(item),
      unitPrice: item.unitPrice,
    })),
    insuranceAmount: tulipInsuranceAmount,
    deliveryFee: delivery.totalFee,
    // Rounded as it is sent.
    discountAmount: Math.round(globalDiscountAmount * 100) / 100,
    deposit: effectiveDeposit,
    taxSettings,
    currency,
  });
  const total = totals.total;
  // How the prices read: with tax included, or before it, with the tax on top.
  const taxDisplay = totals.taxEnabled
    ? { mode: totals.displayMode, taxOnTop: totals.taxAmount ?? 0 }
    : null;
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

  const recapOutboundLeg = delivery.isDeliveryEnabled
    ? buildRecapDeliveryLeg({
        method: delivery.outboundMethod,
        locationId: delivery.pickupLocationId,
        address: delivery.outboundAddress,
        fee: delivery.outboundFee,
        locations: storeLocations,
      })
    : null;
  const recapReturnLeg = delivery.isDeliveryEnabled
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

    try {
      await submitManualReservation(value);
    } finally {
      // Closed either way: a success navigates away, and a failure has to
      // hand the screen back — an overbooking dialog cannot open under a
      // sheet that is still covering it.
      setConfirmDrawer((current) => ({ ...current, isOpen: false }));
    }
  };

  return (
    <>
      <form.AppForm>
        <form.Form className="space-y-xxl">
          <div className="flex flex-col gap-xxl lg:flex-row lg:items-start">
            {/* Flat on the page, in the order that unlocks what follows:
                when (the stock and the prices read it), what, for whom; what
                fewer reservations need folded at the foot. */}
            <div className="min-w-0 flex-1 space-y-xxl">
              <ReservationBlock id="section-period" title={t("sections.when")} first>
                <ReservationPeriodFields
                  start={
                    <form.AppField name="startDate">
                      {(field) => {
                        const timeSlots = getTimeSlotsForDate(field.state.value);
                        return (
                          <field.ReservationDatePicker
                            id="reservation-start-date"
                            showWeekday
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
                  }
                  end={
                    <form.AppField name="endDate">
                      {(field) => {
                        const timeSlots = getTimeSlotsForDate(field.state.value);
                        return (
                          <field.ReservationDatePicker
                            id="reservation-end-date"
                            showWeekday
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
                  }
                  startDate={watchStartDate}
                  endDate={watchEndDate}
                  onQuickDuration={applyQuickDuration}
                  duration={
                    watchStartDate && watchEndDate && !isPeriodReversed && duration > 0
                      ? durationLabel
                      : null
                  }
                >
                  {isPeriodReversed && (
                    <p
                      role="alert"
                      className="text-destructive mt-l flex items-center gap-s text-body-m"
                    >
                      <AlertTriangle className="size-4 shrink-0" />
                      {tErrors("endDateBeforeStart")}
                    </p>
                  )}

                  {/* The period's warnings in one alert, the manager's leave to go on with
                      them as its last line. The dates themselves are the fields above:
                      no second picture of them. */}
                  {watchStartDate &&
                    watchEndDate &&
                    !isPeriodReversed &&
                    duration > 0 &&
                    periodWarnings.length > 0 && (
                      <Alert variant="warning" className="mt-xl">
                        <AlertTriangle />
                        <AlertTitle>
                          {periodWarnings.length === 1
                            ? periodWarnings[0].message
                            : t("warnings.periodTitle", { count: periodWarnings.length })}
                        </AlertTitle>
                        <AlertDescription>
                          {periodWarnings.length === 1 ? (
                            periodWarnings[0].details && <p>{periodWarnings[0].details}</p>
                          ) : (
                            <ul className="list-disc space-y-xxs ps-l">
                              {periodWarnings.map((warning, index) => (
                                <li key={`${warning.type}-${warning.field}-${index}`}>
                                  {warning.message}
                                  {warning.details ? ` · ${warning.details}` : null}
                                </li>
                              ))}
                            </ul>
                          )}
                          <p>{t("warnings.canContinue")}</p>
                        </AlertDescription>
                      </Alert>
                    )}
                </ReservationPeriodFields>
              </ReservationBlock>

              <NewReservationStepProducts
                products={products}
                selectedProducts={selectedProducts}
                customItems={customItems}
                tulipInsurance={insuranceControl}
                startDate={watchStartDate}
                endDate={watchEndDate}
                pickupDayUnbilled={pickupDayUnbilled}
                availabilityWarnings={availabilityWarnings}
                periodAvailability={periodAvailability}
                hasSelectedPeriod={hasSelectedPeriod}
                hasItems={hasItems}
                addProduct={addProduct}
                updateQuantity={updateQuantity}
                updateSelectedAttributes={updateSelectedAttributes}
                removeSelectedProductLine={removeSelectedProductLine}
                onAddCustomItem={() => openCustomItemDialog(null)}
                onEditCustomItem={openCustomItemDialog}
                updateCustomItemQuantity={updateCustomItemQuantity}
                removeCustomItem={removeCustomItem}
                openPriceOverrideDialog={openPriceOverrideDialog}
                calculateDurationForMode={calculateDurationForMode}
                getProductPricingDetails={getProductPricingDetails}
                getCustomItemTotal={getCustomItemTotal}
              />

              <NewReservationStepCustomer
                form={form as unknown as NewReservationFormComponentApi}
                customers={allCustomers}
                clearStepFieldError={clearStepFieldError}
                getFieldErrorMessage={getFieldErrorMessage}
                onCustomerCreated={handleCustomerCreated}
                onExistingCustomerChosen={handleExistingCustomerChosen}
                onNewCustomerOpened={() => analytics.customerModeChosen("new")}
              />

              <div className="edge-t-s space-y-s pt-xxl">
                {delivery.isDeliveryEnabled && (
                  <div id="section-delivery" className="scroll-mt-8">
                    <NewReservationStepDelivery
                      deliverySettings={deliverySettings}
                      deliveryPolicy={delivery.deliveryPolicy}
                      isAddressDeliveryEnabled={delivery.isAddressDeliveryEnabled}
                      pickupOnlyProducts={delivery.pickupOnlyProducts}
                      subtotal={subtotal + tulipInsuranceAmount}
                      currency={displayCurrency}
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
                      onExpand={() => analytics.sectionOpened("delivery")}
                      outboundTooFar={delivery.outboundTooFar}
                      returnTooFar={delivery.returnTooFar}
                      beyondRangeAccepted={delivery.beyondRangeAccepted}
                      onBeyondRangeAcceptedChange={delivery.setBeyondRangeAccepted}
                      outboundTariff={delivery.outboundTariff}
                      returnTariff={delivery.returnTariff}
                      manualOutboundFee={delivery.manualOutboundFee}
                      onManualOutboundFeeChange={delivery.setManualOutboundFee}
                      manualReturnFee={delivery.manualReturnFee}
                      onManualReturnFeeChange={delivery.setManualReturnFee}
                    />
                  </div>
                )}

                <ReservationFold
                  id="section-notes"
                  title={t("internalNotes")}
                  description={t("notesHint")}
                  attr="reservation-section-notes"
                  onOpenChange={(open) => {
                    if (open) analytics.sectionOpened("notes");
                  }}
                >
                  <form.AppField name="internalNotes">
                    {(field) => (
                      <field.Textarea
                        aria-label={t("internalNotes")}
                        placeholder={t("notesPlaceholder")}
                        className="min-h-30 resize-none"
                      />
                    )}
                  </form.AppField>
                </ReservationFold>

                <NewReservationPartnerCard
                  partnerId={partnerId}
                  onChange={setPartnerId}
                  onOpen={() => analytics.sectionOpened("partner")}
                />
              </div>
            </div>

            <aside className="w-full shrink-0 lg:sticky lg:top-6 lg:w-80 xl:w-88">
              <NewReservationSummaryPanel
                itemLines={recapItemLines}
                subtotal={subtotal}
                pickupDayUnbilled={
                  pickupDayUnbilledWindow
                    ? {
                        checked: pickupDayUnbilled,
                        onCheckedChange: (checked) =>
                          form.setFieldValue("pickupDayUnbilled", checked),
                        billedWindow: pickupDayUnbilledWindow,
                        timezone,
                      }
                    : null
                }
                originalSubtotal={originalSubtotal}
                totalSavings={totalSavings}
                tulipInsuranceAmount={tulipInsuranceAmount}
                tulipInsurance={insuranceControl}
                deliveryFee={delivery.totalFee}
                total={total}
                taxDisplay={taxDisplay}
                deposit={deposit}
                discount={globalDiscount}
                discountAmount={globalDiscountAmount}
                onDiscountChange={setGlobalDiscount}
                depositOverride={depositOverride}
                onDepositOverrideChange={setDepositOverride}
                sendConfirmationEmail={sendConfirmationEmail}
                onSendConfirmationEmailChange={setSendConfirmationEmail}
                actions={
                  <div className="space-y-s">
                    {/* Below lg the two decisions live in the bar pinned at the
                        bottom of the screen (below), always within reach. */}
                    <div className="space-y-s max-lg:hidden">
                      <Button
                        type="submit"
                        size="lg"
                        className="w-full"
                        data-attr="reservation-create"
                        isPending={isSaving && !sendAsQuoteRef.current}
                        disabled={isSaving}
                        onClick={() => handleDecision(false)}
                      >
                        <Check data-slot="icon" />
                        {t("create")}
                      </Button>
                      {/* A quote leaves for the customer: the hover says what it
                          holds, and the button's description reads it to
                          screen readers. */}
                      <span id={quoteStockHintId} className="sr-only">
                        {t("quoteStockHint")}
                      </span>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              type="submit"
                              variant="outline"
                              size="lg"
                              className="w-full"
                              data-attr="reservation-quote"
                              isPending={isSaving && sendAsQuoteRef.current}
                              disabled={isSaving}
                              aria-describedby={quoteStockHintId}
                              onClick={() => handleDecision(true)}
                            />
                          }
                        >
                          <FileText data-slot="icon" />
                          {t("sendAsQuote")}
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs">{t("quoteStockHint")}</TooltipContent>
                      </Tooltip>
                      {!isReady && missingMessage && (
                        <p className="text-muted-foreground text-center text-body-s">
                          {missingMessage}
                        </p>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="link-muted"
                      className="w-full"
                      onClick={() => guard(() => router.push("/dashboard/reservations"))}
                    >
                      {tCommon("cancel")}
                    </Button>
                  </div>
                }
              />
            </aside>
          </div>

          {/* Below lg the summary sits under every section: the two decisions
              stay pinned at the bottom of the screen, as in production, with
              what is still missing said above them. */}
          {isSummaryBelowFold && (
            <StepActions className="lg:hidden">
              <div className="flex w-full min-w-0 flex-col gap-s">
                {!isReady && missingMessage && (
                  <p className="text-muted-foreground text-center text-body-s">{missingMessage}</p>
                )}
                <div className="flex min-w-0 items-center gap-s">
                  <Button
                    type="submit"
                    variant="outline"
                    size="lg"
                    className="min-w-0 flex-1 px-l"
                    data-attr="reservation-quote"
                    isPending={isSaving && sendAsQuoteRef.current}
                    disabled={isSaving}
                    onClick={() => handleDecision(true)}
                  >
                    {t("sendAsQuote")}
                  </Button>
                  <Button
                    type="submit"
                    size="lg"
                    className="min-w-0 flex-1 px-l"
                    data-attr="reservation-create"
                    isPending={isSaving && !sendAsQuoteRef.current}
                    disabled={isSaving}
                    onClick={() => handleDecision(false)}
                  >
                    {t("create")}
                  </Button>
                </div>
              </div>
            </StepActions>
          )}
        </form.Form>
      </form.AppForm>

      {leaveGuardDialog}

      <NewReservationConfirmDrawer
        open={confirmDrawer.isOpen}
        onOpenChange={(open) => setConfirmDrawer((current) => ({ ...current, isOpen: open }))}
        asQuote={confirmDrawer.asQuote}
        position={isSummaryBelowFold ? "bottom" : "right"}
        isSubmitting={isSaving}
        onConfirm={handleConfirmDrawerSubmit}
        customer={selectedCustomer}
        isNewCustomer={isNewCustomer}
        startDate={watchStartDate}
        endDate={watchEndDate}
        durationLabel={durationLabel}
        timezone={timezone}
        itemLines={recapItemLines}
        outboundLeg={recapOutboundLeg}
        returnLeg={recapReturnLeg}
        subtotal={subtotal}
        tulipInsurance={tulipInsuranceState}
        deliveryFee={delivery.totalFee}
        discountAmount={globalDiscountAmount}
        deposit={effectiveDeposit}
        total={total}
        taxDisplay={taxDisplay}
        willSendConfirmationEmail={confirmDrawer.asQuote || sendConfirmationEmail}
        periodWarnings={periodWarnings}
        availabilityWarnings={availabilityWarnings}
      />

      <NewReservationCustomItemDialog
        key={customItemDialog.session}
        open={customItemDialog.open}
        onOpenChange={(open) => setCustomItemDialog((current) => ({ ...current, open }))}
        item={customItemDialog.item}
        startDate={watchStartDate}
        endDate={watchEndDate}
        calculateDurationForMode={calculateDurationForMode}
        currency={currency}
        onSave={saveCustomItem}
      />

      {/* Price Override Dialog */}
      <Dialog
        open={priceOverrideDialog.isOpen}
        onOpenChange={(open) => !open && closePriceOverrideDialog()}
      >
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("priceOverride.dialogTitle")}</DialogTitle>
            <DialogDescription>{t("priceOverride.dialogDescription")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-xl">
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
              <div className="space-y-m">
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
                      ? `€/${getPricingUnitLabel(priceOverrideDialog.pricingMode)}`
                      : priceOverrideDialog.mode === "total"
                        ? "€"
                        : "%"
                  }
                  ariaLabel={t("priceOverride.newPrice")}
                  className="w-full"
                />
              </div>

              {/* One reading of the line, before → after: the amount the rules give,
                  struck once a new price is set, the new amount beside it in the
                  colour of the change; how it is reached and the price per period
                  under it. */}
              {(() => {
                const calculatedTotal = priceOverrideDialog.currentPrice * priceOverrideDivisor;
                const changed =
                  resolvedOverrideUnitPrice != null &&
                  priceOverrideDialog.duration > 0 &&
                  Math.abs(resolvedOverrideUnitPrice - priceOverrideDialog.currentPrice) >= 0.005;
                const unitPrice = changed
                  ? resolvedOverrideUnitPrice
                  : priceOverrideDialog.currentPrice;
                return (
                  <div className="bg-muted space-y-xs corner-m p-l">
                    <div className="flex items-baseline justify-between gap-l text-body-m">
                      <span className="text-muted-foreground">
                        {t("priceOverride.totalForPeriod")}
                      </span>
                      <span className="flex items-baseline gap-s tabular-nums">
                        {changed && (
                          <>
                            <span className="text-muted-foreground line-through">
                              {formatCurrency(calculatedTotal, displayCurrency, formatLocale)}
                            </span>
                            <span aria-hidden className="text-muted-foreground">
                              →
                            </span>
                          </>
                        )}
                        <span
                          className={cn(
                            "font-heavy",
                            changed &&
                              resolvedOverrideUnitPrice > priceOverrideDialog.currentPrice &&
                              "text-warning-ink",
                          )}
                        >
                          {formatCurrency(
                            changed
                              ? resolvedOverrideUnitPrice * priceOverrideDivisor
                              : calculatedTotal,
                            displayCurrency,
                            formatLocale,
                          )}
                        </span>
                      </span>
                    </div>
                    <div className="text-muted-foreground flex items-start justify-between gap-l text-body-s">
                      <span>{priceOverrideDialog.note}</span>
                      <span className="shrink-0 tabular-nums">
                        {formatCurrency(unitPrice, displayCurrency, formatLocale)}/
                        {getPricingUnitLabel(priceOverrideDialog.pricingMode)}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={resetPriceOverride}>
              {t("priceOverride.reset")}
            </Button>
            <Button data-dismiss type="button" variant="ghost" onClick={closePriceOverrideDialog}>
              {tCommon("cancel")}
            </Button>
            <Button type="button" onClick={applyPriceOverride}>
              {t("priceOverride.apply")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <ReservationOverbookingDialog
        open={overbookingDialog.isOpen}
        onOpenChange={(open) => setOverbookingDialog((current) => ({ ...current, isOpen: open }))}
        shortfalls={overbookingDialog.shortfalls}
        intent="create"
        isPending={isSaving}
        onConfirm={async () => {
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
      />

      <ReservationGateDialog open={gateDialogOpen} onOpenChange={setGateDialogOpen} />
    </>
  );
}

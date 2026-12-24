"use client";

import { DateChangeReview } from "@/components/reservations/date-change-review";

import { useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";
import { toastManager } from "@louez/ui";
import { Kbd } from "@louez/ui/components/kbd";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, AlertTriangle, Check, Mail } from "lucide-react";

import { Button } from "@louez/ui";
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@louez/ui";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import { Alert, AlertDescription } from "@louez/ui";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@louez/ui";
import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { ReservationOverbookingDialog } from "@/components/dashboard/reservation-overbooking-dialog";
import { ReservationDatePickerControl } from "@/components/form/form-reservation-date-picker";
import {
  calculateDuration,
  formatCurrency,
  getCurrencySymbol,
  resolveReservationBilledWindow,
  shouldApplyPickupDayUnbilled,
  storeTimezone,
} from "@louez/utils";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useBackTo } from "@/hooks/use-back-to";
import { useLeaveGuard } from "@/hooks/use-leave-guard";
import { useStoreDurationRounding, useStoreTimezone } from "@/contexts/store-context";
import { evaluateReservationRules, type ReservationValidationWarning } from "@louez/utils";
import { getDetailedDuration } from "@/lib/utils/duration";
import { formatStoreDate } from "@/lib/utils/store-date";
import { isLegacyTulipInsuranceItem } from "@/lib/integrations/tulip/contracts-insurance";
import type { CustomerNoticePreview } from "@/lib/email/util.customer-notice-preview";
import { orpc } from "@/lib/orpc/react";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import {
  productAnalyticsEvents,
  reservationAnalyticsActions,
  reservationManagementAnalyticsBaseProperties,
} from "@/lib/product-analytics/analytics-events";
import {
  captureReservationActionFailed,
  captureReservationActionStarted,
} from "@/lib/product-analytics/reservation-analytics-client";
import { isInsufficientCapacityResult } from "@/lib/reservations/util.insufficient-capacity";
import type { CapacityShortfall } from "@louez/api/contracts/reservations";
import { linePricingKind } from "@louez/api/services/pricing-facts";
import type { PricingMode } from "@louez/types";
import { CustomerEmailPreview } from "../customer-email-preview";
import { CustomerRow, ReadingSection } from "../reservation-reading-sections";
import { getLineOriginalTotal } from "../util.line-savings";
import { readErrorParams } from "../../util.error-params";
import { NewReservationCustomItemDialog } from "../../new/components/new-reservation-custom-item-dialog";
import {
  firstBookableHalfHour,
  quickDurationEnd,
  ReservationPeriodFields,
} from "../../new/components/new-reservation-period-fields";
import type { NewReservationTulipInsurance } from "../../new/components/new-reservation-tulip-insurance";
import type { ReservationQuickDuration } from "../../new/hooks/use-reservation-form-analytics";
import { useReservationDurationLabel } from "../../new/hooks/use-reservation-duration-label";
import { useTulipLineInsurance } from "../../new/hooks/use-tulip-line-insurance";
import { insuredQuoteItems, tulipInsuranceDisplay } from "../../new/utils/tulip-line-insurance";
import type { CustomItemValues } from "../../new/utils/custom-item-form";
import { EditReservationItemsSection } from "./components/edit-reservation-items-section";
import { EditReservationSummarySection } from "./components/edit-reservation-summary-section";
import { EditReservationDeliveryPolicyAlert } from "./components/edit-reservation-delivery-policy-alert";
import { EditReservationDeliverySection } from "./components/edit-reservation-delivery-section";
import { useEditReservationAvailability } from "./hooks/use-edit-reservation-availability";
import {
  editSummaryFigures,
  previewEditTotals,
  calculateEditableItemPrice,
  useEditReservationPricing,
} from "./hooks/use-edit-reservation-pricing";
import { useEditReservationDelivery } from "./hooks/use-edit-reservation-delivery";
import { isDeliveryOrderAmountEligible } from "@/lib/utils/geo";
import { readEditDeliveryPolicy } from "./utils/util.edit-delivery-policy";
import type { EditReservationFormProps, EditableItem, Product } from "./types";
import {
  toEditableItem,
  toReservationItemPayload,
  withTotalPriceCommitted,
  withUnitPriceCommitted,
} from "./utils/editable-items";

function parseCoordinate(value: string | null): number | null {
  return value ? parseFloat(value) : null;
}

function isSameStoreDay(
  dateA: Date,
  dateB: Date,
  timezone: string | undefined,
  locale: string,
): boolean {
  return (
    formatStoreDate(dateA, timezone, "yyyy-MM-dd", locale) ===
    formatStoreDate(dateB, timezone, "yyyy-MM-dd", locale)
  );
}

function isEmailNotificationResult(
  value: unknown,
): value is { status: "sent" | "failed"; error?: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    (value.status === "sent" || value.status === "failed")
  );
}

function getErrorTranslationKey(error: string): string {
  return error.startsWith("errors.") ? error.replace("errors.", "") : error;
}

function isBufferConflictResult(
  value: unknown,
): value is { bufferConflict: true; failedUnitIds?: string[] } {
  return (
    typeof value === "object" &&
    value !== null &&
    "bufferConflict" in value &&
    value.bufferConflict === true
  );
}

function isTooManyAssignedUnitsResult(value: unknown): value is {
  error: "errors.tooManyAssignedUnits";
  reservationItemId: string;
  assignedCount: number;
} {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    value.error === "errors.tooManyAssignedUnits" &&
    "reservationItemId" in value &&
    typeof value.reservationItemId === "string" &&
    "assignedCount" in value &&
    typeof value.assignedCount === "number"
  );
}

function isAssignedUnitsConflictResult(value: unknown): value is {
  error: "errors.assignedUnitsConflict";
  conflicts: Array<{ identifier: string }>;
} {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    value.error === "errors.assignedUnitsConflict" &&
    "conflicts" in value &&
    Array.isArray(value.conflicts)
  );
}

function roundComparableNumber(value: number): number {
  return Math.round(value * 100) / 100;
}

function buildItemsChangeSignature(items: EditableItem[]): string {
  const comparableItems = items
    .map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
      unitPrice: roundComparableNumber(item.unitPrice),
      depositPerUnit: roundComparableNumber(item.depositPerUnit),
      isManualPrice: item.isManualPrice,
      pricingMode: item.pricingMode,
      productSnapshotName: item.productSnapshot.name.trim(),
      productSnapshotDescription: item.productSnapshot.description?.trim() ?? null,
    }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

  return JSON.stringify(comparableItems);
}

/** A line the edit adds for a product: one unit, priced from its catalogue. */
function draftItemFromProduct(product: Product, id: string): EditableItem {
  return {
    id,
    productId: product.id,
    quantity: 1,
    consumedQuantity: 0,
    unitPrice: parseFloat(product.price),
    depositPerUnit: parseFloat(product.deposit),
    isManualPrice: false,
    productSnapshot: {
      name: product.name,
      description: null,
      images: [],
    },
    product,
    pricingMode: (product.pricingMode ?? "day") as PricingMode,
    pricingKind: linePricingKind({ product }),
    basePeriodMinutes: product.basePeriodMinutes ?? null,
    enforceStrictTiers: product.enforceStrictTiers ?? false,
    stored: null,
  };
}

export function EditReservationForm({
  reservation,
  availableProducts,
  existingReservations,
  currency,
  tulipInsuranceMode,
  storeSettings,
  storeDelivery,
  dateChangeRequest,
  pricedAt,
  devTulipQuote,
}: EditReservationFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations("dashboard.reservations");
  const tBreadcrumbs = useTranslations("dashboard.breadcrumbs");
  const tForm = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const posthog = usePostHog();
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  const durationRounding = useStoreDurationRounding();
  const currencySymbol = getCurrencySymbol(currency);

  const updateReservationMutation = useMutation(
    orpc.dashboard.reservations.updateReservation.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservation.id);
        await queryClient.fetchQuery(
          orpc.dashboard.reservations.get.queryOptions({ input: { id: reservation.id } }),
        );
      },
    }),
  );
  const sendModificationEmailMutation = useMutation(
    orpc.dashboard.reservations.sendModificationEmail.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservation.id);
      },
    }),
  );

  // State
  const [isLoading, setIsLoading] = useState(false);
  const [startDate, setStartDate] = useState<Date | undefined>(new Date(reservation.startDate));
  const [endDate, setEndDate] = useState<Date | undefined>(new Date(reservation.endDate));
  const hasScheduleChanges =
    (startDate?.getTime() ?? 0) !== new Date(reservation.startDate).getTime() ||
    (endDate?.getTime() ?? 0) !== new Date(reservation.endDate).getTime();
  // New dates are priced on the store's clock, the stored ones on the one they were.
  const pricingTimezone = hasScheduleChanges
    ? storeTimezone(timezone)
    : reservation.pricingTimezone;
  // The reservation's own: a change of dates or of the store's rule never sets it.
  const [pickupDayUnbilled, setPickupDayUnbilled] = useState(reservation.pickupDayUnbilled);
  const endMinTime =
    startDate && endDate && isSameStoreDay(startDate, endDate, timezone, formatLocale)
      ? formatStoreDate(startDate, timezone, "TIME_ONLY", formatLocale)
      : "00:00";
  const handleEndDateChange = useCallback(
    (date: Date | undefined) => {
      if (
        date &&
        startDate &&
        isSameStoreDay(startDate, date, timezone, formatLocale) &&
        date < startDate
      ) {
        setEndDate(startDate);
        return;
      }

      setEndDate(date);
    },
    [formatLocale, startDate, timezone],
  );
  const editableReservationItems = reservation.items.filter(
    (item) =>
      !isLegacyTulipInsuranceItem({
        isCustomItem: item.isCustomItem,
        productSnapshot: item.productSnapshot,
      }),
  );
  const initialEditableItems = useMemo(
    () =>
      editableReservationItems.map((item) =>
        toEditableItem(item, new Date(reservation.startDate), new Date(reservation.endDate)),
      ),
    [editableReservationItems, reservation.startDate, reservation.endDate],
  );
  const legacyInsuranceAmount = reservation.items.reduce((sum, item) => {
    if (
      !isLegacyTulipInsuranceItem({
        isCustomItem: item.isCustomItem,
        productSnapshot: item.productSnapshot,
      })
    ) {
      return sum;
    }

    const parsed = Number(item.totalPrice);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return sum;
    }

    return sum + parsed;
  }, 0);
  const initialTulipInsuranceAmount = (() => {
    const parsedInsuranceAmount = Number(reservation.tulipInsuranceAmount ?? "0");
    if (Number.isFinite(parsedInsuranceAmount) && parsedInsuranceAmount > 0) {
      return parsedInsuranceAmount;
    }

    return legacyInsuranceAmount;
  })();
  const [items, setItems] = useState<EditableItem[]>(initialEditableItems);
  const [validationWarningsToConfirm, setValidationWarningsToConfirm] = useState<
    ReservationValidationWarning[]
  >([]);
  const [showValidationConfirmDialog, setShowValidationConfirmDialog] = useState(false);
  // The save the turnover buffer refused, waiting for the user to override it.
  const [bufferConflictOverride, setBufferConflictOverride] = useState<{
    allowOverbooking: boolean;
  } | null>(null);
  // The server's refusal for lack of stock, with the save it answered: confirming sends it again.
  const [overbookingDialog, setOverbookingDialog] = useState<{
    isOpen: boolean;
    shortfalls: CapacityShortfall[];
    overrideTurnoverBuffer: boolean;
  }>({ isOpen: false, shortfalls: [], overrideTurnoverBuffer: false });
  const [notifyCustomerByEmail, setNotifyCustomerByEmail] = useState(false);
  const [emailRetryWarning, setEmailRetryWarning] = useState<string | null>(null);
  // The insurance, product by product as at creation: each insurable
  // product starts as the stored lines say (a line saved before the choice
  // was recorded follows the reservation), a product added takes the
  // reservation's choice.
  const reservationInsured = reservation.tulipInsuranceOptIn === true;
  const insuranceProducts = useMemo(() => {
    const byId = new Map<string, { id: string; tulipInsurable?: boolean }>();
    for (const product of availableProducts) byId.set(product.id, product);
    for (const item of reservation.items) {
      if (item.product) byId.set(item.product.id, item.product);
    }
    return [...byId.values()];
  }, [availableProducts, reservation.items]);
  const initialInsuranceChoices = useMemo(() => {
    const choices: Record<string, boolean> = {};
    for (const item of editableReservationItems) {
      if (!item.productId) continue;
      const insured = item.tulipInsured ?? reservationInsured;
      // A product on several lines is insured when one of them is.
      choices[item.productId] = (choices[item.productId] ?? false) || insured;
    }
    return choices;
  }, [editableReservationItems, reservationInsured]);
  const lineInsurance = useTulipLineInsurance({
    mode: tulipInsuranceMode,
    defaultOptIn: tulipInsuranceMode === "required" || reservationInsured,
    products: insuranceProducts,
    selectedProducts: items,
    initialChoices: initialInsuranceChoices,
  });
  // A period already started: the insurer accepts no change, and the save
  // takes the insurance off (`errors.tulipInsuranceDisabledPastDate`).
  const isTulipInsurancePastDateBlocked =
    tulipInsuranceMode !== "no_public" &&
    startDate !== undefined &&
    startDate.getTime() < Date.now();
  const isProductInsured = useCallback(
    (productId: string) => !isTulipInsurancePastDateBlocked && lineInsurance.isInsured(productId),
    [isTulipInsurancePastDateBlocked, lineInsurance.isInsured],
  );
  const insuredProductIds = isTulipInsurancePastDateBlocked ? [] : lineInsurance.insuredProductIds;
  // A stored line whose product is no longer mapped to Tulip has no chip: it
  // keeps what it holds (no choice is sent for it), and an insured one keeps
  // the reservation insured — never dropped because a mapping changed.
  const isChoosableProduct = useCallback(
    (productId: string) => lineInsurance.insurableProductIds.includes(productId),
    [lineInsurance.insurableProductIds],
  );
  const keepsStoredInsurance =
    tulipInsuranceMode !== "no_public" &&
    editableReservationItems.some(
      (item) =>
        item.productId !== null &&
        !isChoosableProduct(item.productId) &&
        items.some((line) => line.productId === item.productId && line.quantity > 0) &&
        (item.tulipInsured ?? reservationInsured),
    );
  const effectiveTulipInsuranceOptIn =
    !isTulipInsurancePastDateBlocked &&
    (tulipInsuranceMode === "required" ||
      (tulipInsuranceMode === "optional" &&
        (insuredProductIds.length > 0 || keepsStoredInsurance)));
  // What the form loaded, to tell an insurance changed from one left as it was.
  const insuranceSignature = [...insuredProductIds].sort().join("|");
  const [initialInsurance] = useState(() => ({
    optIn: effectiveTulipInsuranceOptIn,
    signature: insuranceSignature,
  }));
  const tulipInsuranceQuoteItems = useMemo(
    () =>
      insuredQuoteItems(
        items.flatMap((item) =>
          item.productId ? [{ productId: item.productId, quantity: item.quantity }] : [],
        ),
        isProductInsured,
      ),
    [isProductInsured, items],
  );
  const tulipInsuranceQuoteRequest = useMemo(() => {
    if (
      !effectiveTulipInsuranceOptIn ||
      isTulipInsurancePastDateBlocked ||
      !startDate ||
      !endDate ||
      endDate.getTime() <= startDate.getTime() ||
      tulipInsuranceQuoteItems.length === 0
    ) {
      return null;
    }

    return {
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      tulipInsuranceOptIn: true,
      items: tulipInsuranceQuoteItems,
    };
  }, [
    effectiveTulipInsuranceOptIn,
    endDate,
    isTulipInsurancePastDateBlocked,
    startDate,
    tulipInsuranceQuoteItems,
  ]);
  const tulipInsuranceQuoteInput = {
    reservationId: reservation.id,
    payload:
      tulipInsuranceQuoteRequest ??
      ({
        startDate: (startDate ?? new Date(reservation.startDate)).toISOString(),
        endDate: (endDate ?? new Date(reservation.endDate)).toISOString(),
        tulipInsuranceOptIn: false,
        items: [],
      } as const),
  };
  const tulipInsuranceQuoteQuery = useQuery({
    ...orpc.dashboard.reservations.previewTulipQuote.queryOptions({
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
  // Development only: a quote simulated for a store not connected to Tulip.
  const simulatedTulipQuote =
    devTulipQuote && tulipInsuranceQuoteRequest ? devTulipQuote(tulipInsuranceQuoteItems) : null;
  const tulipInsuranceQuotePreview = simulatedTulipQuote
    ? {
        ...simulatedTulipQuote,
        appliedOptIn: true,
        quoteUnavailable: false,
        quoteError: null as string | null,
      }
    : tulipInsuranceQuoteQuery.data;
  const quotedTulipInsuranceAmount =
    tulipInsuranceQuotePreview?.appliedOptIn && tulipInsuranceQuotePreview.amount > 0
      ? tulipInsuranceQuotePreview.amount
      : 0;
  const quoteFallbackTulipInsuranceAmount =
    isTulipInsuranceQuoteLoading ||
    tulipInsuranceQuotePreview?.quoteUnavailable ||
    tulipInsuranceQuoteQuery.isError
      ? initialTulipInsuranceAmount
      : 0;
  const originalPeriodMs =
    new Date(reservation.endDate).getTime() - new Date(reservation.startDate).getTime();
  const currentPeriodMs =
    startDate && endDate ? endDate.getTime() - startDate.getTime() : originalPeriodMs;
  const isPeriodReduced = currentPeriodMs < originalPeriodMs;
  const fixedTulipInsuranceAmount = effectiveTulipInsuranceOptIn
    ? Math.max(
        quotedTulipInsuranceAmount > 0
          ? quotedTulipInsuranceAmount
          : quoteFallbackTulipInsuranceAmount,
        isPeriodReduced ? initialTulipInsuranceAmount : 0,
      )
    : 0;
  const tulipInsuranceQuoteErrorKey = tulipInsuranceQuoteQuery.isError
    ? "errors.tulipQuoteFailed"
    : (tulipInsuranceQuotePreview?.quoteError ?? null);
  const tulipInsuranceQuoteErrorMessage = tulipInsuranceQuoteErrorKey
    ? tErrors(tulipInsuranceQuoteErrorKey.replace("errors.", ""))
    : null;
  const tulipInsuranceState = tulipInsuranceDisplay({
    insuredCount: insuredProductIds.length,
    // The reservation has its customer: the quote is never an estimate.
    hasCustomer: true,
    isLoading: isTulipInsuranceQuoteLoading,
    inclusionEnabled:
      effectiveTulipInsuranceOptIn && tulipInsuranceQuotePreview?.inclusionEnabled === true,
    amount: fixedTulipInsuranceAmount,
  });
  const tulipInsuranceSummary: NewReservationTulipInsurance | undefined =
    tulipInsuranceMode === "no_public"
      ? undefined
      : {
          canChoose: lineInsurance.canChoose && !isTulipInsurancePastDateBlocked,
          insurableCount: lineInsurance.insurableProductIds.length,
          isInsured: isProductInsured,
          onToggle: (productId) => lineInsurance.toggle(productId),
          onSetAll: (insured) => lineInsurance.setAll(insured),
          display: tulipInsuranceState,
          quoteErrorMessage: tulipInsuranceQuoteErrorMessage,
        };
  const insuranceLockedLabel = isTulipInsurancePastDateBlocked
    ? tForm("tulipInsurance.pastStartLocked")
    : undefined;
  // An insured reservation whose period has started: saving takes the
  // insurance off (the insurer accepts no change any more), said plainly as
  // production did, whether or not a product is still mapped.
  const insurancePastStartWarning =
    isTulipInsurancePastDateBlocked && (reservationInsured || initialTulipInsuranceAmount > 0)
      ? tForm("tulipInsurance.pastStartRemoves")
      : undefined;

  // The custom item dialog, the one creation opens: keyed by each opening.
  const [customItemDialog, setCustomItemDialog] = useState({ open: false, session: 0 });

  // Original values for comparison
  const originalSubtotal = parseFloat(reservation.subtotalAmount);
  const originalDeposit = parseFloat(reservation.depositAmount);
  const originalDeliveryFee = parseFloat(reservation.deliveryFee ?? "0");
  // The rental's length as creation says it ("2 jours, 5 heures"), the one it
  // had struck before it once the dates change it.
  const originalStart = new Date(reservation.startDate);
  const originalEnd = new Date(reservation.endDate);
  const originalDurationLabel = useReservationDurationLabel(
    getDetailedDuration(originalStart, originalEnd),
    calculateDuration(originalStart, originalEnd, "day"),
  );
  const newDurationLabel = useReservationDurationLabel(
    startDate && endDate ? getDetailedDuration(startDate, endDate) : null,
    startDate && endDate ? calculateDuration(startDate, endDate, "day") : 0,
  );
  const hasPeriod = Boolean(startDate && endDate && endDate > startDate);
  // A length in one click, as at creation: from the start, the end follows.
  const applyQuickDuration = (id: ReservationQuickDuration) => {
    const start = startDate ?? firstBookableHalfHour(0);
    if (!startDate) setStartDate(start);
    handleEndDateChange(quickDurationEnd(start, id));
  };
  const { getDurationForMode, calculations } = useEditReservationPricing({
    startDate,
    endDate,
    items,
    fixedChargesTotal: fixedTulipInsuranceAmount,
    storedWindow: {
      start: new Date(reservation.startDate),
      end: new Date(reservation.endDate),
      pickupDayUnbilled: reservation.pickupDayUnbilled,
    },
    pickupDayUnbilled,
    timezone: pricingTimezone,
    currency,
    pricedAt,
  });
  const { availabilityWarnings, availableQuantityByProduct } = useEditReservationAvailability({
    startDate,
    endDate,
    items,
    products: availableProducts,
    existingReservations,
    turnoverBufferMinutes: storeSettings?.turnoverBufferMinutes ?? 0,
  });

  // Delivery state
  const delivery = useEditReservationDelivery({
    storeDelivery,
    initialDelivery: reservation.delivery,
    subtotal: calculations.linesSubtotal,
  });

  // Handlers
  const handleQuantityChange = (itemId: string, quantity: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, quantity: Math.max(1, quantity) } : item,
      ),
    );
  };

  const handlePriceChange = (
    itemId: string,
    price: number,
    shownUnitPrice: number,
    pricingMode: PricingMode,
  ) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? withUnitPriceCommitted(item, { price, shownUnitPrice, pricingMode })
          : item,
      ),
    );
  };

  const handleItemTotalPriceChange = (
    itemId: string,
    totalPrice: number,
    shownTotalPrice: number,
    pricingMode: PricingMode,
  ) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? withTotalPriceCommitted(item, {
              totalPrice,
              shownTotalPrice,
              pricingMode,
              duration: startDate && endDate ? getDurationForMode(pricingMode) : 0,
            })
          : item,
      ),
    );
  };

  const handleDepositChange = (itemId: string, depositPerUnit: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, depositPerUnit: Math.max(0, depositPerUnit) } : item,
      ),
    );
  };

  const handleToggleManualPrice = (
    itemId: string,
    effectiveUnitPrice?: number,
    pricingMode?: PricingMode,
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        if (item.isManualPrice && item.product) {
          return { ...item, isManualPrice: false, unitPrice: parseFloat(item.product.price) };
        }
        return {
          ...item,
          isManualPrice: true,
          unitPrice: effectiveUnitPrice ?? item.unitPrice,
          pricingMode: pricingMode ?? item.pricingMode,
        };
      }),
    );
  };

  const handleRemoveItem = (itemId: string) => {
    if (items.length <= 1) {
      toastManager.add({ title: t("edit.cannotRemoveLastItem"), type: "error" });
      return;
    }
    setItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const handleAddProduct = (productId: string) => {
    const product = availableProducts.find((p) => p.id === productId);
    if (!product) return;

    const existing = items.find((item) => item.productId === productId);
    if (existing) {
      handleQuantityChange(existing.id, existing.quantity + 1);
      return;
    }

    setItems((prev) => [...prev, draftItemFromProduct(product, `new-${Date.now()}`)]);
  };

  // A custom item from the dialog creation uses: a line priced by hand, per
  // period or one amount whatever the length.
  const handleAddCustomItem = (values: CustomItemValues) => {
    const newItem: EditableItem = {
      id: `custom-${Date.now()}`,
      productId: null,
      quantity: values.quantity,
      consumedQuantity: 0,
      unitPrice: values.unitPrice,
      depositPerUnit: values.deposit,
      isManualPrice: true,
      productSnapshot: {
        name: values.name,
        description: values.description || null,
        images: [],
      },
      product: null,
      pricingMode: values.pricingMode,
      pricingKind: values.pricingKind,
      stored: null,
    };

    setItems((prev) => [...prev, newItem]);
    setCustomItemDialog((current) => ({ ...current, open: false }));
    toastManager.add({ title: tForm("customItem.added"), type: "success" });
  };

  const getRuleWarnings = useCallback((): ReservationValidationWarning[] => {
    if (!startDate || !endDate) return [];

    return evaluateReservationRules({
      startDate,
      endDate,
      storeSettings,
    });
  }, [startDate, endDate, storeSettings]);

  const getWarningLabel = useCallback(
    (warning: ReservationValidationWarning) => {
      const key = warning.key.replace("errors.", "");
      return tErrors(key, warning.params || {});
    },
    [tErrors],
  );

  const saveReservation = async ({
    overrideTurnoverBuffer = false,
    allowOverbooking = false,
  }: { overrideTurnoverBuffer?: boolean; allowOverbooking?: boolean } = {}) => {
    if (!startDate || !endDate) return;

    if (items.length === 0) {
      toastManager.add({ title: t("edit.noItems"), type: "error" });
      return;
    }
    captureReservationActionStarted({
      reservationId: reservation.id,
      reservationStatus: reservation.status,
      action: reservationAnalyticsActions.editReservation,
      source: "reservation_edit",
      properties: {
        item_count: items.length,
        notify_customer: notifyCustomerByEmail,
        override_turnover_buffer: overrideTurnoverBuffer,
        allow_overbooking: allowOverbooking,
      },
    });
    setIsLoading(true);
    try {
      // Build delivery payload when delivery is available
      const deliveryPayload = storeDelivery
        ? {
            outbound: {
              method: delivery.outbound.method as "store" | "address",
              ...(delivery.outbound.method === "address"
                ? {
                    address: delivery.outbound.address.address,
                    city: delivery.outbound.address.city,
                    postalCode: delivery.outbound.address.postalCode,
                    country: delivery.outbound.address.country,
                    latitude: delivery.outbound.address.latitude ?? undefined,
                    longitude: delivery.outbound.address.longitude ?? undefined,
                  }
                : {
                    locationId: delivery.outbound.locationId,
                  }),
            },
            return: {
              method: delivery.inbound.method as "store" | "address",
              ...(delivery.inbound.method === "address"
                ? {
                    address: delivery.inbound.address.address,
                    city: delivery.inbound.address.city,
                    postalCode: delivery.inbound.address.postalCode,
                    country: delivery.inbound.address.country,
                    latitude: delivery.inbound.address.latitude ?? undefined,
                    longitude: delivery.inbound.address.longitude ?? undefined,
                  }
                : {
                    locationId: delivery.inbound.locationId,
                  }),
            },
          }
        : undefined;

      const result = await updateReservationMutation.mutateAsync({
        reservationId: reservation.id,
        payload: {
          startDate,
          endDate,
          pickupDayUnbilled,
          notifyCustomerByEmail,
          tulipInsuranceOptIn: effectiveTulipInsuranceOptIn,
          overrideTurnoverBuffer,
          allowOverbooking,
          delivery: deliveryPayload,
          items: items.map((item) => ({
            ...toReservationItemPayload(item),
            // Chosen product by product; the server checks it against Tulip.
            // A product no longer mapped sends no choice: its line keeps its own.
            ...(tulipInsuranceMode !== "no_public" &&
            item.productId &&
            isChoosableProduct(item.productId)
              ? { tulipInsured: isProductInsured(item.productId) }
              : {}),
          })),
          expectedTotal: shownTotal,
          loadedEditToken: reservation.editToken,
        },
      });

      if (result.error) {
        captureReservationActionFailed({
          reservationId: reservation.id,
          reservationStatus: reservation.status,
          action: reservationAnalyticsActions.editReservation,
          source: "reservation_edit",
          properties: { error_code: result.error },
        });
        if (isBufferConflictResult(result)) {
          setBufferConflictOverride({ allowOverbooking });
          return;
        }

        if (isInsufficientCapacityResult(result)) {
          posthog.capture(productAnalyticsEvents.dashboardReservationCapacityBlocked, {
            ...reservationManagementAnalyticsBaseProperties,
            reservation_id: reservation.id,
            shortfall_count: result.shortfalls.length,
            shortfall_product_ids: result.shortfalls.map((shortfall) => shortfall.productId),
            source: "reservation_edit",
          });
          setOverbookingDialog({
            isOpen: true,
            shortfalls: result.shortfalls,
            overrideTurnoverBuffer,
          });
          return;
        }

        if (
          result.error === "errors.reservationChangedMeanwhile" ||
          result.error === "errors.reservationStatusChanged"
        ) {
          // The form holds what was read before the other change: only a
          // reload brings the reservation as it is now (a reservation no
          // longer editable then opens its own page).
          toastManager.add({
            title: tErrors(getErrorTranslationKey(result.error)),
            type: "error",
            actionProps: {
              children: tCommon("refresh"),
              onClick: () => window.location.reload(),
            },
          });
          return;
        }

        if (isTooManyAssignedUnitsResult(result)) {
          const itemName =
            items.find((item) => item.id === result.reservationItemId)?.productSnapshot.name ??
            result.reservationItemId;
          toastManager.add({
            title: tErrors("tooManyAssignedUnits", {
              item: itemName,
              assignedCount: result.assignedCount,
            }),
            type: "error",
          });
          return;
        }

        if (isAssignedUnitsConflictResult(result)) {
          const identifiers = result.conflicts
            .map((conflict) => conflict.identifier)
            .filter((identifier) => identifier.length > 0)
            .join(", ");
          toastManager.add({
            title: tErrors("assignedUnitsConflict", { identifiers }),
            type: "error",
          });
          return;
        }

        toastManager.add({
          title: tErrors(
            getErrorTranslationKey(result.error),
            "errorParams" in result ? readErrorParams(result.errorParams) : undefined,
          ),
          type: "error",
        });
      } else {
        const warnings = result.warnings;
        if (Array.isArray(warnings) && warnings.length > 0) {
          const toastableWarnings = warnings.filter(
            (warning: ReservationValidationWarning) =>
              warning.code !== "min_duration" &&
              warning.key !== "errors.minRentalDurationViolation",
          );

          const warningMessage = toastableWarnings
            .map((warning: ReservationValidationWarning) => getWarningLabel(warning))
            .join(" • ");

          if (warningMessage) {
            toastManager.add({ title: warningMessage, type: "warning" });
          }
        }

        const emailNotification = isEmailNotificationResult(result.emailNotification)
          ? result.emailNotification
          : null;
        if (emailNotification?.status === "failed") {
          setEmailRetryWarning(t("edit.emailNotificationFailed"));
          toastManager.add({ title: t("edit.savedEmailFailed"), type: "warning" });
          return;
        }

        setEmailRetryWarning(null);
        toastManager.add({
          title: emailNotification?.status === "sent" ? t("edit.savedEmailSent") : t("edit.saved"),
          type: "success",
        });
        // The mutation already invalidated the reservation queries; the detail
        // and edit pages read from them, so no router refresh is needed.
        router.push(`/dashboard/reservations/${reservation.id}`);
      }
    } catch (error) {
      captureReservationActionFailed({
        reservationId: reservation.id,
        reservationStatus: reservation.status,
        action: reservationAnalyticsActions.editReservation,
        source: "reservation_edit",
        properties: {
          error_code:
            error instanceof Error && error.message.startsWith("errors.")
              ? error.message
              : "reservation_update_failed",
        },
      });
      if (error instanceof Error && error.message.startsWith("errors.")) {
        toastManager.add({
          title: tErrors(getErrorTranslationKey(error.message)),
          type: "error",
        });
        return;
      }

      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSave = async () => {
    if (!startDate || !endDate) {
      toastManager.add({ title: t("edit.datesRequired"), type: "error" });
      return;
    }

    if (endDate.getTime() <= startDate.getTime()) {
      toastManager.add({ title: tErrors("endDateBeforeStart"), type: "error" });
      return;
    }

    if (delivery.isCalculating) {
      toastManager.add({ title: tForm("loading"), type: "error" });
      return;
    }

    // Check for delivery errors
    if (delivery.hasErrors) {
      return;
    }
    if (deliveryPolicyError) {
      toastManager.add({ title: deliveryPolicyError, type: "error" });
      return;
    }

    const warnings = getRuleWarnings();
    if (warnings.length > 0) {
      setValidationWarningsToConfirm(warnings);
      setShowValidationConfirmDialog(true);
      return;
    }

    await saveReservation();
  };

  const handleConfirmOverbooking = async () => {
    posthog.capture(productAnalyticsEvents.dashboardReservationOverbookingConfirmed, {
      ...reservationManagementAnalyticsBaseProperties,
      reservation_id: reservation.id,
      shortfall_count: overbookingDialog.shortfalls.length,
      source: "reservation_edit",
    });
    const { overrideTurnoverBuffer } = overbookingDialog;
    setOverbookingDialog({ isOpen: false, shortfalls: [], overrideTurnoverBuffer: false });
    await saveReservation({ overrideTurnoverBuffer, allowOverbooking: true });
  };

  const handleConfirmBufferOverride = async () => {
    if (!bufferConflictOverride) return;
    const { allowOverbooking } = bufferConflictOverride;
    setBufferConflictOverride(null);
    await saveReservation({ overrideTurnoverBuffer: true, allowOverbooking });
  };

  const handleConfirmWarningSave = async () => {
    setShowValidationConfirmDialog(false);
    await saveReservation();
  };

  const handleRetryModificationEmail = async () => {
    setIsLoading(true);
    try {
      await sendModificationEmailMutation.mutateAsync({
        reservationId: reservation.id,
        payload: {
          previousStartDate: reservation.startDate,
          previousEndDate: reservation.endDate,
        },
      });
      setEmailRetryWarning(null);
      toastManager.add({ title: t("edit.emailNotificationSent"), type: "success" });
      router.push(`/dashboard/reservations/${reservation.id}`);
    } catch {
      setEmailRetryWarning(t("edit.emailNotificationFailed"));
      toastManager.add({ title: t("edit.emailNotificationRetryFailed"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const hasDeliveryAddressChanges =
    ((delivery.outbound.method === "address" ||
      reservation.delivery.outboundMethod === "address") &&
      (delivery.outbound.address.address !== (reservation.delivery.deliveryAddress ?? "") ||
        delivery.outbound.address.latitude !==
          parseCoordinate(reservation.delivery.deliveryLatitude) ||
        delivery.outbound.address.longitude !==
          parseCoordinate(reservation.delivery.deliveryLongitude))) ||
    ((delivery.inbound.method === "address" || reservation.delivery.returnMethod === "address") &&
      (delivery.inbound.address.address !== (reservation.delivery.returnAddress ?? "") ||
        delivery.inbound.address.latitude !==
          parseCoordinate(reservation.delivery.returnLatitude) ||
        delivery.inbound.address.longitude !==
          parseCoordinate(reservation.delivery.returnLongitude)));

  // What the lines' products allow, once the edit changes its legs or its
  // products: also in a store that shows no delivery section.
  const editDeliveryPolicy = readEditDeliveryPolicy({
    deliverySettings: storeDelivery?.settings ?? storeSettings?.delivery,
    store: storeDelivery ?? { latitude: null, longitude: null },
    products: [
      ...availableProducts,
      ...items.flatMap((item) => (item.product ? [item.product] : [])),
    ],
    productIds: items.flatMap((item) => (item.productId ? [item.productId] : [])),
    initialProductIds: initialEditableItems.flatMap((item) =>
      item.productId ? [item.productId] : [],
    ),
    legs: { outbound: delivery.outbound.method, return: delivery.inbound.method },
    initialLegs: {
      outbound: reservation.delivery.outboundMethod,
      return: reservation.delivery.returnMethod,
    },
  });
  const deliveryPolicyRefusal = editDeliveryPolicy.refusal;
  const deliveryPolicyError = deliveryPolicyRefusal
    ? tErrors(deliveryPolicyRefusal.error.replace("errors.", ""), deliveryPolicyRefusal.params)
    : null;

  // As the checkout and the server apply it: a delivery the customer could choose only.
  const deliveryMinimumAmount = storeDelivery?.settings.minimumOrderAmountForDelivery ?? null;
  const deliveryMinimumWarning =
    storeDelivery &&
    deliveryMinimumAmount !== null &&
    !isDeliveryOrderAmountEligible(
      calculations.linesSubtotal,
      storeDelivery.settings,
      editDeliveryPolicy.policy,
    ) &&
    (delivery.outbound.method === "address" || delivery.inbound.method === "address")
      ? tForm("deliveryMinimumOverrideWarning", {
          amount: formatCurrency(deliveryMinimumAmount, currency, formatLocale),
        })
      : null;

  const hasDeliveryLocationChanges =
    ((delivery.outbound.method === "store" || reservation.delivery.outboundMethod === "store") &&
      delivery.outbound.locationId !== reservation.delivery.pickupLocationId) ||
    ((delivery.inbound.method === "store" || reservation.delivery.returnMethod === "store") &&
      delivery.inbound.locationId !== reservation.delivery.returnLocationId);

  const originalItemsSignature = useMemo(
    () => buildItemsChangeSignature(initialEditableItems),
    [initialEditableItems],
  );
  const currentItemsSignature = useMemo(() => buildItemsChangeSignature(items), [items]);
  const hasItemChanges = currentItemsSignature !== originalItemsSignature;

  // The totals the form shows, whose total the edit sends: the server refuses
  // to write another one (slice 11).
  const shownTotals = previewEditTotals({
    items: calculations.items,
    insuranceAmount: fixedTulipInsuranceAmount,
    discountAmount: parseFloat(reservation.discountAmount ?? "0"),
    deliveryFee: delivery.totalFee,
    deposit: calculations.deposit,
    storeTax: storeSettings?.tax,
    recordedTaxDisplayMode: reservation.taxDisplayMode ?? null,
    currency,
  });
  const shownTotal = shownTotals.total;
  const summaryFigures = editSummaryFigures({
    storedTotal: parseFloat(reservation.totalAmount),
    preview: shownTotals,
    discountAmount: parseFloat(reservation.discountAmount ?? "0"),
    rentalPaid: reservation.rentalPaid,
    currency,
  });

  const hasChanges =
    hasScheduleChanges ||
    pickupDayUnbilled !== reservation.pickupDayUnbilled ||
    calculations.subtotal !== originalSubtotal ||
    effectiveTulipInsuranceOptIn !== initialInsurance.optIn ||
    insuranceSignature !== initialInsurance.signature ||
    hasItemChanges ||
    delivery.totalFee !== originalDeliveryFee ||
    delivery.outbound.method !== reservation.delivery.outboundMethod ||
    delivery.inbound.method !== reservation.delivery.returnMethod ||
    hasDeliveryLocationChanges ||
    hasDeliveryAddressChanges;

  // Changes not saved yet ask before leaving. The back arrow and « Annuler »
  // return through the history when the reservation is where the user came
  // from: restored from the client cache, not rendered again.
  const { guard, dialog: leaveGuardDialog } = useLeaveGuard(hasChanges);
  const goBack = useBackTo(`/dashboard/reservations/${reservation.id}`);
  const { copy: copyNumber } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: t("numberCopied"), type: "success" }),
    onError: () => toastManager.add({ title: t("numberCopyError"), type: "error" }),
  });

  // "Don't bill the pickup day", offered where it changes a price (a return
  // on a later day, a line priced per day or longer), or while it is on.
  const pickupDayUnbilledWindow =
    startDate && endDate
      ? resolveReservationBilledWindow({
          start: startDate,
          end: endDate,
          timezone: pricingTimezone,
          pickupDayUnbilled: true,
          // Each line as the form prices it: a custom line or a price typed by hand included.
          products: items.map((item) => ({
            pricingKind: item.pricingKind,
            pricingMode: item.pricingMode,
            basePeriodMinutes: item.basePeriodMinutes ?? null,
          })),
        })
      : null;
  // A marketplace booking bills its pickup day: offered only to turn off a flag it holds.
  const showsPickupDayUnbilled = reservation.marketplaceBooking
    ? reservation.pickupDayUnbilled
    : pickupDayUnbilledWindow !== null || pickupDayUnbilled || reservation.pickupDayUnbilled;
  // New dates the store's rule would decide otherwise: said, never applied.
  const pickupDayUnbilledRule = storeSettings?.pickupDayUnbilled;
  const ruleWouldNotBillPickupDay =
    hasScheduleChanges && startDate && endDate && pickupDayUnbilledRule?.enabled
      ? shouldApplyPickupDayUnbilled({
          start: startDate,
          end: endDate,
          timezone,
          rule: pickupDayUnbilledRule,
        })
      : null;
  const pickupDayUnbilledHint =
    ruleWouldNotBillPickupDay === null || ruleWouldNotBillPickupDay === pickupDayUnbilled
      ? null
      : ruleWouldNotBillPickupDay
        ? tForm("pickupDayUnbilledRuleWouldNotBill")
        : tForm("pickupDayUnbilledRuleWouldBill");
  // The dates the "modified" e-mail will show: the old ones only when they move.
  const modificationEmailPreview = useMemo<CustomerNoticePreview | null>(
    () =>
      startDate && endDate
        ? {
            kind: "reservationModified",
            previousPeriod: hasScheduleChanges
              ? {
                  startDate: new Date(reservation.startDate),
                  endDate: new Date(reservation.endDate),
                }
              : null,
            period: { startDate, endDate },
          }
        : null,
    [startDate, endDate, hasScheduleChanges, reservation.startDate, reservation.endDate],
  );

  // The add handler increments quantity when the product is already present.
  const availableToAdd = availableProducts;
  // What one unit costs for the dates, so the catalogue answers "how much?" as at creation.
  const priceLabelByProduct = useMemo(() => {
    const map = new Map<string, string>();
    if (!startDate || !endDate || endDate <= startDate) return map;
    for (const product of availableToAdd) {
      const { totalPrice } = calculateEditableItemPrice(
        draftItemFromProduct(product, `price-${product.id}`),
        startDate,
        endDate,
        pricingTimezone,
        true,
        currency,
        pricedAt,
        pickupDayUnbilled,
        durationRounding,
      );
      map.set(product.id, formatCurrency(totalPrice, currency, formatLocale));
    }
    return map;
  }, [
    availableToAdd,
    currency,
    durationRounding,
    endDate,
    formatLocale,
    pickupDayUnbilled,
    pricedAt,
    pricingTimezone,
    startDate,
  ]);

  // What each line had before its savings, struck above its price as at
  // creation: the rate's saving the pricing gives, or, while the dates are
  // the stored ones, what the stored line recorded (its rate's saving, the
  // discount set on it), for the quantity it now has.
  const storedOriginalPerUnit = new Map(
    reservation.items.map((stored) => {
      const original = getLineOriginalTotal(stored);
      return [stored.id, original === null ? null : original / Math.max(1, stored.quantity)];
    }),
  );
  const lineOriginalTotals = new Map(
    calculations.items.map((item) => {
      const original =
        item.savings > 0
          ? item.totalPrice + item.savings
          : hasScheduleChanges
            ? null
            : (storedOriginalPerUnit.get(item.id) ?? null) === null
              ? null
              : (storedOriginalPerUnit.get(item.id) as number) * item.quantity;
      return [item.id, original !== null && original - item.totalPrice >= 0.01 ? original : null];
    }),
  );
  const lineSavings = calculations.items.reduce((sum, item) => {
    const original = lineOriginalTotals.get(item.id);
    return original == null ? sum : sum + original - item.totalPrice;
  }, 0);
  const unitCount = calculations.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <TooltipProvider>
      {dateChangeRequest ? (
        <DateChangeReview
          reservationId={reservation.id}
          request={dateChangeRequest}
          dateLabel={formatStoreDate(
            dateChangeRequest.requestedEndDate,
            timezone,
            "DATE_AT_TIME",
            formatLocale,
          )}
          canWrite
          onApply={() => {
            setEndDate(new Date(dateChangeRequest.requestedEndDate));
            setNotifyCustomerByEmail(true);
          }}
        />
      ) : null}

      <DashboardBreadcrumbLabel
        pathname={`/dashboard/reservations/${reservation.id}`}
        label={`#${reservation.number}`}
      />
      <DashboardBreadcrumbLabel label={tBreadcrumbs("reservationsEdit")} />
      <div className="@container/detail">
        {/* Header: the reservation page's own, on the same white ground. */}
        <header className="flex items-center gap-m">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  onClick={() => guard(goBack)}
                  variant="ghost"
                  size="icon"
                  aria-label={tCommon("back")}
                  className="-ms-m shrink-0"
                />
              }
            >
              <ArrowLeft />
            </TooltipTrigger>
            <TooltipContent>{tCommon("back")}</TooltipContent>
          </Tooltip>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-l gap-y-xs">
            <h1 className="min-w-0 font-display text-body-xl font-medium wrap-anywhere @min-[40rem]/detail:text-display-xs">
              {t("edit.title")}
            </h1>
            {/* The number as a key: a click copies it, without its #. */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    className="shrink-0 cursor-copy corner-s outline-none focus-visible:ring-1 focus-visible:ring-ring/50 [&:hover>kbd]:bg-accent"
                    onClick={() => void copyNumber(reservation.number)}
                  />
                }
              >
                <Kbd className="h-6 px-s font-data text-body-s tabular-nums transition-colors">
                  #{reservation.number}
                </Kbd>
              </TooltipTrigger>
              <TooltipContent>{t("copyNumber")}</TooltipContent>
            </Tooltip>
          </div>
          <div className="flex shrink-0 items-center gap-m">
            <Button
              onClick={() => guard(goBack)}
              variant="outline"
              className="hidden @min-[40rem]/detail:inline-flex"
            >
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={handleSave}
              isPending={isLoading}
              disabled={delivery.isCalculating || !hasChanges}
            >
              <Check data-slot="icon" />
              {t("edit.save")}
            </Button>
          </div>
        </header>

        <div className="mt-xl">
          {emailRetryWarning && (
            <Alert variant="warning" className="mb-xl sm:mb-xxl">
              <Mail className="h-4 w-4" />
              <AlertDescription className="ml-m">
                <div className="flex flex-col gap-l sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-body-m font-medium text-warning-ink">
                    {emailRetryWarning}
                  </span>
                  <div className="flex shrink-0 gap-m">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => router.push(`/dashboard/reservations/${reservation.id}`)}
                    >
                      {t("edit.ignoreEmailFailure")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleRetryModificationEmail}
                      isPending={isLoading}
                    >
                      <Mail data-slot="icon" />
                      {t("edit.retryEmailNotification")}
                    </Button>
                  </div>
                </div>
              </AlertDescription>
            </Alert>
          )}

          {/* As the reservation page: flat sections on the left, a hairline
              between two, the summary alone in its column. */}
          <div className="flex flex-col gap-xxl @min-[56rem]/detail:grid @min-[56rem]/detail:grid-cols-[minmax(0,1fr)_24rem] @min-[56rem]/detail:items-start @min-[56rem]/detail:gap-x-[calc(var(--space-xxl)*4/3)]">
            <div className="flex min-w-0 flex-col gap-xxl">
              {/* The customer, read as the reservation page reads them: an
                  edit never changes who it is for. */}
              <ReadingSection className="@container/customer">
                <CustomerRow
                  customer={reservation.customer}
                  name={`${reservation.customer.firstName} ${reservation.customer.lastName}`.trim()}
                  readOnly={false}
                />
              </ReadingSection>

              {/* The products, the dates first in the card, as at creation. */}
              <EditReservationItemsSection
                period={
                  <ReservationPeriodFields
                    start={
                      <ReservationDatePickerControl
                        id="edit-reservation-start-date"
                        showWeekday
                        label={tForm("startDate")}
                        value={startDate}
                        onChange={setStartDate}
                        minTime="00:00"
                        maxTime="23:59"
                        timeStep={30}
                        timezone={timezone}
                        range={{
                          role: "start",
                          otherValue: endDate,
                          onOtherChange: handleEndDateChange,
                        }}
                      />
                    }
                    end={
                      <ReservationDatePickerControl
                        id="edit-reservation-end-date"
                        showWeekday
                        label={tForm("endDate")}
                        value={endDate}
                        onChange={handleEndDateChange}
                        minTime={endMinTime}
                        maxTime="23:59"
                        timeStep={30}
                        referenceDate={startDate}
                        timezone={timezone}
                        range={{
                          role: "end",
                          otherValue: startDate,
                          onOtherChange: setStartDate,
                        }}
                      />
                    }
                    startDate={startDate}
                    endDate={endDate}
                    onQuickDuration={applyQuickDuration}
                    duration={
                      hasPeriod ? (
                        newDurationLabel !== originalDurationLabel ? (
                          <>
                            <span className="line-through">{originalDurationLabel}</span>
                            <ArrowRight aria-hidden className="size-3.5" />
                            <span className="text-foreground font-medium">{newDurationLabel}</span>
                          </>
                        ) : (
                          newDurationLabel
                        )
                      ) : null
                    }
                  />
                }
                calculations={calculations}
                originalTotals={lineOriginalTotals}
                availabilityWarnings={availabilityWarnings}
                availableToAdd={availableToAdd}
                availableQuantityByProduct={availableQuantityByProduct}
                priceLabelByProduct={priceLabelByProduct}
                itemsCount={items.length}
                currencySymbol={currencySymbol}
                currency={currency}
                onOpenCustomItemDialog={() =>
                  setCustomItemDialog((current) => ({ open: true, session: current.session + 1 }))
                }
                onAddProduct={handleAddProduct}
                onQuantityChange={handleQuantityChange}
                onPriceChange={handlePriceChange}
                onTotalPriceChange={handleItemTotalPriceChange}
                onDepositChange={handleDepositChange}
                onToggleManualPrice={handleToggleManualPrice}
                onRemoveItem={handleRemoveItem}
                getLineInsurance={(item) =>
                  tulipInsuranceSummary &&
                  item.productId &&
                  lineInsurance.insurableProductIds.includes(item.productId)
                    ? {
                        insured: isProductInsured(item.productId),
                        locked:
                          tulipInsuranceMode === "required" || isTulipInsurancePastDateBlocked,
                        lockedHint: insuranceLockedLabel,
                        onToggle: () => item.productId && lineInsurance.toggle(item.productId),
                      }
                    : undefined
                }
              />

              {/* Delivery Card */}
              {!storeDelivery && deliveryPolicyError && (
                <ReadingSection>
                  <EditReservationDeliveryPolicyAlert message={deliveryPolicyError} />
                </ReadingSection>
              )}
              {storeDelivery && (
                <EditReservationDeliverySection
                  outbound={delivery.outbound}
                  inbound={delivery.inbound}
                  totalFee={delivery.totalFee}
                  isDeliveryIncluded={delivery.isDeliveryIncluded}
                  deliveryMinimumWarning={deliveryMinimumWarning}
                  deliveryPolicyError={deliveryPolicyError}
                  deliverySettings={storeDelivery.settings}
                  storeAddress={storeDelivery.address}
                  locations={storeDelivery.locations}
                  currency={currency}
                  onOutboundMethodChange={delivery.setOutboundMethod}
                  onInboundMethodChange={delivery.setInboundMethod}
                  onOutboundLocationChange={delivery.setOutboundLocationId}
                  onInboundLocationChange={delivery.setInboundLocationId}
                  onOutboundAddressChange={delivery.setOutboundAddress}
                  onInboundAddressChange={delivery.setInboundAddress}
                />
              )}
            </div>

            {/* Sidebar */}
            <div className="space-y-xl sm:space-y-xxl min-w-0 @min-[56rem]/detail:sticky @min-[56rem]/detail:top-24">
              {/* Summary Card */}
              <EditReservationSummarySection
                startDate={startDate}
                endDate={endDate}
                timezone={timezone}
                itemCount={unitCount}
                lineSavings={lineSavings}
                insuranceDisplay={tulipInsuranceState}
                insurance={tulipInsuranceSummary}
                insuranceLockedLabel={insuranceLockedLabel}
                insuranceWarning={insurancePastStartWarning}
                availabilityWarnings={availabilityWarnings}
                figures={summaryFigures}
                originalDeposit={originalDeposit}
                originalDeliveryFee={originalDeliveryFee}
                calculations={calculations}
                pickupDayUnbilled={
                  showsPickupDayUnbilled
                    ? {
                        checked: pickupDayUnbilled,
                        onCheckedChange: setPickupDayUnbilled,
                        billedWindow: pickupDayUnbilledWindow,
                        timezone: pricingTimezone,
                        hint: pickupDayUnbilledHint,
                      }
                    : null
                }
                deliveryFee={delivery.totalFee}
                currency={currency}
                isLoading={isLoading}
                isDeliveryCalculating={delivery.isCalculating}
                hasChanges={hasChanges}
                notifyCustomerByEmail={notifyCustomerByEmail}
                onNotifyCustomerByEmailChange={setNotifyCustomerByEmail}
                hasScheduleChanges={hasScheduleChanges}
                emailPreview={
                  <CustomerEmailPreview
                    reservationId={reservation.id}
                    customerName={reservation.customer.firstName}
                    preview={modificationEmailPreview}
                    className="-me-s"
                  />
                }
                onSave={handleSave}
              />
            </div>
          </div>
        </div>
      </div>

      <NewReservationCustomItemDialog
        key={customItemDialog.session}
        open={customItemDialog.open}
        onOpenChange={(open) => setCustomItemDialog((current) => ({ ...current, open }))}
        item={null}
        startDate={startDate}
        endDate={endDate}
        calculateDurationForMode={calculateDuration}
        currency={currency}
        onSave={handleAddCustomItem}
      />

      <Dialog open={showValidationConfirmDialog} onOpenChange={setShowValidationConfirmDialog}>
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("edit.warningDialogTitle")}</DialogTitle>
            <DialogDescription>{t("edit.warningDialogDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-m">
              <Alert variant="warning" role={null}>
                <AlertDescription className="text-warning-ink">
                  <ul className="space-y-m">
                    {validationWarningsToConfirm.map((warning, index) => (
                      <li key={`${warning.code}-${index}`}>{getWarningLabel(warning)}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
              <p className="text-body-m text-muted-foreground">{tForm("warnings.canContinue")}</p>
            </div>
          </DialogPanel>

          <DialogFooter>
            <Button
              data-dismiss
              variant="ghost"
              onClick={() => setShowValidationConfirmDialog(false)}
              disabled={isLoading}
            >
              {tCommon("cancel")}
            </Button>
            <Button onClick={handleConfirmWarningSave} isPending={isLoading}>
              <AlertTriangle data-slot="icon" />
              {t("edit.confirmWithWarnings")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <AlertDialog
        open={bufferConflictOverride !== null}
        onOpenChange={(open) => {
          if (!open) setBufferConflictOverride(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{tErrors("turnoverBufferConflict")}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              {tCommon("cancel")}
            </AlertDialogClose>
            <Button onClick={handleConfirmBufferOverride}>{tCommon("confirm")}</Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      <ReservationOverbookingDialog
        open={overbookingDialog.isOpen}
        onOpenChange={(open) => setOverbookingDialog((current) => ({ ...current, isOpen: open }))}
        shortfalls={overbookingDialog.shortfalls}
        intent="edit"
        isPending={isLoading}
        onConfirm={handleConfirmOverbooking}
      />
      {leaveGuardDialog}
    </TooltipProvider>
  );
}

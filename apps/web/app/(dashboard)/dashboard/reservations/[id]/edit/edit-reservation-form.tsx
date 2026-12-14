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
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  AlertTriangle,
  Check,
  Mail,
} from "lucide-react";

import { Button, Spinner } from "@louez/ui";
import { Card, CardContent, CardTitle } from "@louez/ui";
import { Input } from "@louez/ui";
import { Label } from "@louez/ui";
import { Textarea } from "@louez/ui";
import { Checkbox } from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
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
import { RentalPeriodTimeline } from "@/components/dashboard/rental-period-timeline";
import { ReservationOverbookingDialog } from "@/components/dashboard/reservation-overbooking-dialog";
import { ReservationDatePickerControl } from "@/components/form/form-reservation-date-picker";
import { cn, formatCurrency, getCurrencySymbol } from "@louez/utils";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useBackTo } from "@/hooks/use-back-to";
import { useLeaveGuard } from "@/hooks/use-leave-guard";
import { useStoreTimezone } from "@/contexts/store-context";
import { evaluateReservationRules, type ReservationValidationWarning } from "@louez/utils";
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
import { EditReservationItemsSection } from "./components/edit-reservation-items-section";
import { EditReservationSummarySection } from "./components/edit-reservation-summary-section";
import { EditReservationDeliveryPolicyAlert } from "./components/edit-reservation-delivery-policy-alert";
import { EditReservationDeliverySection } from "./components/edit-reservation-delivery-section";
import { useEditReservationAvailability } from "./hooks/use-edit-reservation-availability";
import {
  editSummaryFigures,
  previewEditTotals,
  useEditReservationPricing,
} from "./hooks/use-edit-reservation-pricing";
import { useEditReservationDelivery } from "./hooks/use-edit-reservation-delivery";
import { isDeliveryOrderAmountEligible } from "@/lib/utils/geo";
import { readEditDeliveryPolicy } from "./utils/util.edit-delivery-policy";
import type { EditReservationFormProps, EditableItem } from "./types";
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
}: EditReservationFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations("dashboard.reservations");
  const tBreadcrumbs = useTranslations("dashboard.breadcrumbs");
  const tForm = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tPricing = useTranslations("dashboard.settings.reservationSettings");
  const tProductForm = useTranslations("dashboard.products.form");
  const tErrors = useTranslations("errors");
  const posthog = usePostHog();
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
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
  const initialTulipInsuranceOptIn =
    tulipInsuranceMode === "required"
      ? true
      : tulipInsuranceMode === "optional"
        ? reservation.tulipInsuranceOptIn === true
        : false;
  const [tulipInsuranceOptIn, setTulipInsuranceOptIn] = useState(initialTulipInsuranceOptIn);
  const isTulipInsurancePastDateBlocked =
    tulipInsuranceMode !== "no_public" &&
    startDate !== undefined &&
    startDate.getTime() < Date.now();
  const effectiveTulipInsuranceOptIn =
    !isTulipInsurancePastDateBlocked &&
    (tulipInsuranceMode === "required"
      ? true
      : tulipInsuranceMode === "optional"
        ? tulipInsuranceOptIn
        : false);
  const tulipInsuranceQuoteItems = useMemo(
    () =>
      items
        .filter(
          (item): item is EditableItem & { productId: string } =>
            typeof item.productId === "string" && item.productId.length > 0 && item.quantity > 0,
        )
        .map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
    [items],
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

  // Custom item dialog state
  const [showCustomItemDialog, setShowCustomItemDialog] = useState(false);
  const [customItemForm, setCustomItemForm] = useState({
    name: "",
    description: "",
    unitPrice: "",
    totalPrice: "",
    deposit: "",
    quantity: "1",
    pricingMode: "day" as PricingMode,
    pricingKind: "duration" as "duration" | "fixed",
  });

  // Original values for comparison
  const originalSubtotal = parseFloat(reservation.subtotalAmount);
  const originalDeposit = parseFloat(reservation.depositAmount);
  const originalDeliveryFee = parseFloat(reservation.deliveryFee ?? "0");
  // The detail's wording ("2 jours et 19 heures"), not the billed day count.
  const formatDuration = (start: Date, end: Date) => {
    const totalHours = Math.floor((end.getTime() - start.getTime()) / 3_600_000);
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    return [
      days > 0 && tCommon("days", { count: days }),
      hours > 0 && tCommon("hours", { count: hours }),
    ]
      .filter(Boolean)
      .join(` ${tCommon("and")} `);
  };
  const originalDurationLabel = formatDuration(
    new Date(reservation.startDate),
    new Date(reservation.endDate),
  );
  const newDurationLabel = startDate && endDate ? formatDuration(startDate, endDate) : "";
  const { getDurationForMode, getDurationUnit, calculations } =
    useEditReservationPricing({
      startDate,
      endDate,
      items,
      fixedChargesTotal: fixedTulipInsuranceAmount,
      storedWindow: {
        start: new Date(reservation.startDate),
        end: new Date(reservation.endDate),
      },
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
    subtotal: calculations.subtotal,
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

    const newItem: EditableItem = {
      id: `new-${Date.now()}`,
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

    setItems((prev) => [...prev, newItem]);
  };

  // Custom item handlers
  const resetCustomItemForm = () => {
    setCustomItemForm({
      name: "",
      description: "",
      unitPrice: "",
      totalPrice: "",
      deposit: "",
      quantity: "1",
      pricingMode: "day",
      pricingKind: "duration",
    });
  };

  // A custom line's price multiplies by its periods, or once for a flat fee.
  const customItemPeriods = (form: typeof customItemForm) =>
    form.pricingKind === "fixed" ? 1 : getDurationForMode(form.pricingMode);

  const withCustomTotal = (form: typeof customItemForm): typeof customItemForm => {
    const unit = parseFloat(form.unitPrice) || 0;
    const qty = parseInt(form.quantity) || 1;
    const total = unit * customItemPeriods(form) * qty;
    return { ...form, totalPrice: unit > 0 && total > 0 ? total.toFixed(2) : "" };
  };

  const handleTotalPriceChange = (value: string) => {
    const total = parseFloat(value) || 0;
    const qty = parseInt(customItemForm.quantity) || 1;
    const periods = customItemPeriods(customItemForm);
    const unit = periods > 0 && qty > 0 ? total / (periods * qty) : 0;
    setCustomItemForm((prev) => ({
      ...prev,
      totalPrice: value,
      unitPrice: unit > 0 ? unit.toFixed(2) : "",
    }));
  };

  const handleUnitPriceChange = (value: string) => {
    setCustomItemForm((prev) => withCustomTotal({ ...prev, unitPrice: value }));
  };

  const handleCustomItemQuantityChange = (value: string) => {
    setCustomItemForm((prev) => withCustomTotal({ ...prev, quantity: value }));
  };

  const handleAddCustomItem = () => {
    const name = customItemForm.name.trim();
    if (!name) {
      toastManager.add({ title: tForm("customItem.nameRequired"), type: "error" });
      return;
    }

    const totalPrice = parseFloat(customItemForm.totalPrice) || 0;
    const unitPrice = parseFloat(customItemForm.unitPrice) || 0;
    const quantity = parseInt(customItemForm.quantity) || 1;
    const deposit = parseFloat(customItemForm.deposit) || 0;

    if (totalPrice <= 0 && unitPrice <= 0) {
      toastManager.add({ title: tForm("customItem.priceRequired"), type: "error" });
      return;
    }

    const periods = customItemPeriods(customItemForm);
    if (periods <= 0) {
      toastManager.add({ title: tForm("customItem.selectPeriodFirst"), type: "error" });
      return;
    }

    const effectiveUnitPrice = unitPrice > 0 ? unitPrice : totalPrice / (periods * quantity);

    const newItem: EditableItem = {
      id: `custom-${Date.now()}`,
      productId: null,
      quantity,
      consumedQuantity: 0,
      unitPrice: effectiveUnitPrice,
      depositPerUnit: deposit,
      isManualPrice: true,
      productSnapshot: {
        name,
        description: customItemForm.description || null,
        images: [],
      },
      product: null,
      pricingMode: customItemForm.pricingMode,
      pricingKind: customItemForm.pricingKind,
      stored: null,
    };

    setItems((prev) => [...prev, newItem]);
    resetCustomItemForm();
    setShowCustomItemDialog(false);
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
          notifyCustomerByEmail,
          tulipInsuranceOptIn: effectiveTulipInsuranceOptIn,
          overrideTurnoverBuffer,
          allowOverbooking,
          delivery: deliveryPayload,
          items: items.map(toReservationItemPayload),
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
          title: tErrors(getErrorTranslationKey(result.error)),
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
      calculations.subtotal,
      storeDelivery.settings,
      editDeliveryPolicy.policy,
    ) &&
    (delivery.outbound.method === "address" || delivery.inbound.method === "address")
      ? tForm("deliveryMinimumOverrideWarning", {
          amount: formatCurrency(deliveryMinimumAmount, currency),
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
    (startDate?.getTime() ?? 0) !== new Date(reservation.startDate).getTime() ||
    (endDate?.getTime() ?? 0) !== new Date(reservation.endDate).getTime() ||
    calculations.subtotal !== originalSubtotal ||
    effectiveTulipInsuranceOptIn !== initialTulipInsuranceOptIn ||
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

  const hasScheduleChanges =
    (startDate?.getTime() ?? 0) !== new Date(reservation.startDate).getTime() ||
    (endDate?.getTime() ?? 0) !== new Date(reservation.endDate).getTime();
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
                  <div className="space-y-l">
                    <div className="grid gap-xl sm:grid-cols-2">
                      <div className="space-y-m">
                        <Label className="text-body-s">{t("edit.startDate")}</Label>
                        <ReservationDatePickerControl
                          id="edit-reservation-start-date"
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
                      </div>
                      <div className="space-y-m">
                        <Label className="text-body-s">{t("edit.endDate")}</Label>
                        <ReservationDatePickerControl
                          id="edit-reservation-end-date"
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
                      </div>
                    </div>
                    {startDate && endDate && endDate > startDate && (
                      <RentalPeriodTimeline
                        startDate={startDate}
                        endDate={endDate}
                        timezone={timezone}
                      />
                    )}
                    {/* The length it had, struck, once the dates change it. */}
                    {newDurationLabel && newDurationLabel !== originalDurationLabel && (
                      <p className="flex flex-wrap items-center gap-x-m gap-y-xs text-body-m">
                        <span className="text-muted-foreground line-through">
                          {originalDurationLabel}
                        </span>
                        <ArrowRight className="text-muted-foreground h-3.5 w-3.5" />
                        <span className="font-medium">{newDurationLabel}</span>
                      </p>
                    )}
                  </div>
                }
                calculations={calculations}
                originalTotals={lineOriginalTotals}
                availabilityWarnings={availabilityWarnings}
                availableToAdd={availableToAdd}
                availableQuantityByProduct={availableQuantityByProduct}
                itemsCount={items.length}
                currencySymbol={currencySymbol}
                currency={currency}
                getDurationUnit={getDurationUnit}
                onOpenCustomItemDialog={() => setShowCustomItemDialog(true)}
                onAddProduct={handleAddProduct}
                onQuantityChange={handleQuantityChange}
                onPriceChange={handlePriceChange}
                onTotalPriceChange={handleItemTotalPriceChange}
                onDepositChange={handleDepositChange}
                onToggleManualPrice={handleToggleManualPrice}
                onRemoveItem={handleRemoveItem}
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
              {tulipInsuranceMode !== "no_public" && (
                <Card>
                  <CardContent className="p-xl sm:p-xxl space-y-l">
                    <CardTitle render={<h2 />} className="text-body-l">
                      {tForm("tulipInsurance.title")}
                    </CardTitle>
                    <p className="text-body-s text-muted-foreground">
                      {tForm("tulipInsurance.appliesMappedProducts")}
                    </p>

                    {isTulipInsurancePastDateBlocked && (
                      <Alert variant="warning">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertDescription className="ml-m text-body-s">
                          {tForm("tulipInsurance.pastStartWarning")}
                        </AlertDescription>
                      </Alert>
                    )}

                    {tulipInsuranceMode === "required" ? (
                      <p
                        className={cn(
                          "text-body-m font-medium",
                          isTulipInsurancePastDateBlocked
                            ? "text-warning-ink"
                            : "text-success",
                        )}
                      >
                        {isTulipInsurancePastDateBlocked
                          ? tForm("tulipInsurance.disabledPastStart")
                          : tForm("tulipInsurance.required")}
                      </p>
                    ) : (
                      <div className="flex items-center space-x-m">
                        <Checkbox
                          id="edit-form-tulip-insurance-opt-in"
                          checked={effectiveTulipInsuranceOptIn}
                          disabled={isTulipInsurancePastDateBlocked}
                          onCheckedChange={(checked) => {
                            if (isTulipInsurancePastDateBlocked) return;
                            setTulipInsuranceOptIn(checked === true);
                          }}
                        />
                        <label
                          htmlFor="edit-form-tulip-insurance-opt-in"
                          className={cn(
                            "text-body-m",
                            isTulipInsurancePastDateBlocked
                              ? "cursor-not-allowed text-muted-foreground"
                              : "cursor-pointer",
                          )}
                        >
                          {tForm("tulipInsurance.optionalLabel")}
                        </label>
                      </div>
                    )}

                    {effectiveTulipInsuranceOptIn && !isTulipInsurancePastDateBlocked && (
                      <div className="space-y-m">
                        {isTulipInsuranceQuoteLoading ? (
                          <div className="flex items-center gap-m text-body-s text-muted-foreground">
                            <Spinner className="h-3 w-3" />
                            <span>{tForm("tulipInsurance.calculating")}</span>
                          </div>
                        ) : fixedTulipInsuranceAmount > 0 ? (
                          <p className="text-body-s font-medium text-muted-foreground">
                            {tForm("tulipInsurance.estimatedAmount", {
                              amount: formatCurrency(fixedTulipInsuranceAmount, currency),
                            })}
                          </p>
                        ) : null}

                        {tulipInsuranceQuoteErrorMessage && (
                          <Alert variant="warning">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertDescription className="ml-m text-body-s">
                              {tForm("tulipInsurance.previewUnavailable")}{" "}
                              {tulipInsuranceQuoteErrorMessage}
                            </AlertDescription>
                          </Alert>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Summary Card */}
              <EditReservationSummarySection
                startDate={startDate}
                endDate={endDate}
                timezone={timezone}
                itemCount={unitCount}
                lineSavings={lineSavings}
                insuranceAmount={fixedTulipInsuranceAmount}
                availabilityWarnings={availabilityWarnings}
                figures={summaryFigures}
                originalDeposit={originalDeposit}
                originalDeliveryFee={originalDeliveryFee}
                calculations={calculations}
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

      {/* Custom Item Dialog */}
      <Dialog open={showCustomItemDialog} onOpenChange={setShowCustomItemDialog}>
        <DialogPopup className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{tForm("customItem.dialogTitle")}</DialogTitle>
            <DialogDescription>{tForm("customItem.dialogDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            {/* Two columns on a wide screen: what the item is, then its price. */}
            <div className="grid gap-xxl md:grid-cols-2">
            <div className="space-y-xl">
              <div className="space-y-m">
                <Label htmlFor="custom-name">{tForm("customItem.name")} *</Label>
                <Input
                  id="custom-name"
                  placeholder={tForm("customItem.namePlaceholder")}
                  value={customItemForm.name}
                  onChange={(e) => setCustomItemForm({ ...customItemForm, name: e.target.value })}
                />
              </div>

              <div className="space-y-m">
                <Label htmlFor="custom-description">{tForm("customItem.description")}</Label>
                <Textarea
                  id="custom-description"
                  placeholder={tForm("customItem.descriptionPlaceholder")}
                  value={customItemForm.description}
                  onChange={(e) =>
                    setCustomItemForm({ ...customItemForm, description: e.target.value })
                  }
                  className="resize-none"
                  rows={6}
                />
              </div>

            </div>

            <div className="space-y-xl">
              {/* How it is priced, as a product is: one amount, or by the period. */}
              <div className="space-y-m">
                <Label>{tProductForm("pricingKindQuestion")}</Label>
                <SegmentedControl
                  fullWidth
                  aria-label={tProductForm("pricingKindQuestion")}
                  value={customItemForm.pricingKind}
                  onValueChange={(value) => {
                    const pricingKind = value as "duration" | "fixed";
                    setCustomItemForm((prev) => withCustomTotal({ ...prev, pricingKind }));
                  }}
                >
                  <SegmentedControlItem value="duration">
                    {tProductForm("pricingKindDuration")}
                  </SegmentedControlItem>
                  <SegmentedControlItem value="fixed">
                    {tProductForm("pricingKindFixed")}
                  </SegmentedControlItem>
                </SegmentedControl>
                <p className="text-body-s text-muted-foreground">
                  {customItemForm.pricingKind === "fixed"
                    ? tProductForm("pricingKindFixedDescription")
                    : `${getDurationForMode(customItemForm.pricingMode)} ${getDurationUnit(customItemForm.pricingMode)} × ${customItemForm.quantity || 1} ${tForm("customItem.units")}`}
                </p>
              </div>

              {customItemPeriods(customItemForm) > 0 ? (
                <div className="grid grid-cols-2 gap-xl">
                  {customItemForm.pricingKind === "duration" && (
                    <div className="col-span-2 space-y-m">
                      <Label htmlFor="custom-pricing-mode">{tForm("pricingMode")}</Label>
                      <Select
                        value={customItemForm.pricingMode}
                        onValueChange={(value) => {
                          if (value === null) return;
                          const pricingMode = value as PricingMode;
                          setCustomItemForm((prev) => withCustomTotal({ ...prev, pricingMode }));
                        }}
                      >
                        <SelectTrigger id="custom-pricing-mode">
                          <SelectValue>
                            {customItemForm.pricingMode === "hour"
                              ? tPricing("pricingHour")
                              : customItemForm.pricingMode === "day"
                                ? tPricing("pricingDay")
                                : tPricing("pricingWeek")}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="hour" label={tPricing("pricingHour")}>
                            {tPricing("pricingHour")}
                          </SelectItem>
                          <SelectItem value="day" label={tPricing("pricingDay")}>
                            {tPricing("pricingDay")}
                          </SelectItem>
                          <SelectItem value="week" label={tPricing("pricingWeek")}>
                            {tPricing("pricingWeek")}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="space-y-m">
                    <Label htmlFor="custom-unit">
                      {customItemForm.pricingKind === "fixed"
                        ? tProductForm("fixedPrice")
                        : tForm("customItem.unitPrice")}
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
                        className="pr-[calc(var(--space-xxl)*2)] tabular-nums"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-body-m text-muted-foreground">
                        {customItemForm.pricingKind === "fixed"
                          ? currencySymbol
                          : `${currencySymbol}/${getDurationUnit(customItemForm.pricingMode)}`}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-m">
                    <Label htmlFor="custom-total">{tForm("customItem.totalPrice")} *</Label>
                    <div className="relative">
                      <Input
                        id="custom-total"
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={customItemForm.totalPrice}
                        onChange={(e) => handleTotalPriceChange(e.target.value)}
                        className="pr-[calc(var(--space-xxl)*4/3)] tabular-nums"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-body-m text-muted-foreground">
                        {currencySymbol}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-m">
                    <Label htmlFor="custom-quantity">{tForm("customItem.quantity")}</Label>
                    <Input
                      id="custom-quantity"
                      type="number"
                      min="1"
                      value={customItemForm.quantity}
                      onChange={(e) => handleCustomItemQuantityChange(e.target.value)}
                      className="tabular-nums"
                    />
                  </div>
                  <div className="space-y-m">
                    <Label htmlFor="custom-deposit">{tForm("customItem.deposit")}</Label>
                    <div className="relative">
                      <Input
                        id="custom-deposit"
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={customItemForm.deposit}
                        onChange={(e) =>
                          setCustomItemForm({ ...customItemForm, deposit: e.target.value })
                        }
                        className="pr-[calc(var(--space-xxl)*4/3)] tabular-nums"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-body-m text-muted-foreground">
                        {currencySymbol}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <Alert>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>{tForm("customItem.selectPeriodFirst")}</AlertDescription>
                </Alert>
              )}
            </div>
            </div>
          </DialogPanel>

          <DialogFooter>
            <Button
              data-dismiss
              type="button"
              variant="ghost"
              onClick={() => {
                resetCustomItemForm();
                setShowCustomItemDialog(false);
              }}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="button"
              onClick={handleAddCustomItem}
              disabled={customItemPeriods(customItemForm) === 0}
            >
              <Plus className="h-4 w-4 mr-m" />
              {tForm("customItem.addButton")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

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

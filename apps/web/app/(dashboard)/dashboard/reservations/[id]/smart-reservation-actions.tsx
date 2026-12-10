"use client";

import { toastManager } from "@louez/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  CheckCircle,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileClock,
  Loader2,
  Package,
  PackageMinus,
  PackageOpen,
  Shield,
  XCircle,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePostHog } from "posthog-js/react";
import { useState } from "react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Card,
  CardContent,
  Checkbox,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Label,
  Textarea,
} from "@louez/ui";
import type { ContractSignatureMode } from "@louez/types";
import { cn, formatCurrency } from "@louez/utils";

import { ReservationGateDialog } from "@/components/dashboard/reservation-gate-dialog";
import { ReservationOverbookingDialog } from "@/components/dashboard/reservation-overbooking-dialog";
import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

import { isReservationGateRefusal } from "@/lib/billing/reservation-gate-error";
import { isContractSignatureRequiredRefusal } from "@/lib/reservations/contract-signature-refusal";
import { readInspectionRequiredRefusal } from "@/lib/reservations/inspection-required-refusal";
import {
  CONFIRMED_ANYWAY_EVENT,
  overridesAfter,
  readStatusStockRefusal,
  type StatusStockOverrides,
  type StatusStockRefusal,
} from "@/lib/reservations/status-stock-refusal";
import { readUnitConflictRefusal } from "@/lib/reservations/unit-conflict-refusal";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import {
  reservationAnalyticsActions,
  reservationManagementAnalyticsBaseProperties,
} from "@/lib/product-analytics/analytics-events";
import {
  captureReservationActionFailed,
  captureReservationActionStarted,
} from "@/lib/product-analytics/reservation-analytics-client";
import { getReservationStatusAnalyticsAction } from "@/lib/product-analytics/reservation-analytics";
import type { StoreTargetStatus } from "@louez/api/contracts/reservations";

import { ContractInStoreSignDialog } from "./contract-in-store-sign-dialog";
import { MobileReservationQuickActions } from "./mobile-reservation-quick-actions";
import {
  ReservationPreparationRow,
  type ReservationPreparation,
} from "./reservation-preparation-row";

type ReservationStatus =
  | "pending"
  | "confirmed"
  | "ongoing"
  | "completed"
  | "cancelled"
  | "rejected"
  | "quote"
  | "declined";
type InspectionMode = "optional" | "recommended" | "required";
type ActionWarning = {
  key: string;
  params?: Record<string, string | number>;
};

interface SmartReservationActionsProps {
  readOnly?: boolean;
  reservationId: string;
  status: ReservationStatus;
  startDate: Date;
  endDate: Date;
  // Payment info
  rentalAmount: number;
  rentalPaid: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  // Flags
  hasOnlinePaymentPending?: boolean;
  hasActiveAuthorization?: boolean;
  currency?: string;
  // Inspection info
  inspectionEnabled?: boolean;
  inspectionMode?: InspectionMode;
  hasDepartureInspection?: boolean;
  hasReturnInspection?: boolean;
  // Contract info
  contractSigned: boolean;
  contractSignatureMode: ContractSignatureMode;
  // Preparation: null while the store does not mark reservations prepared
  preparation?: ReservationPreparation | null;
  customerName: string;
  onRecordPayment: () => void;
  /** Given while something can come back in part: opens the partial return. */
  onPartialReturn?: () => void;
}

export function SmartReservationActions({
  reservationId,
  status,
  startDate,
  endDate,
  rentalAmount,
  rentalPaid,
  depositAmount,
  depositCollected,
  depositReturned,
  hasOnlinePaymentPending = false,
  hasActiveAuthorization = false,
  currency = "EUR",
  inspectionEnabled = false,
  inspectionMode = "optional",
  hasDepartureInspection = false,
  hasReturnInspection = false,
  contractSigned,
  contractSignatureMode,
  preparation = null,
  customerName,
  onRecordPayment,
  onPartialReturn,
  readOnly = false,
}: SmartReservationActionsProps) {
  const t = useTranslations("dashboard.reservations");
  const tInspection = useTranslations("dashboard.settings.inspection");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  const queryClient = useQueryClient();
  const posthog = usePostHog();

  const [isLoading, setIsLoading] = useState(false);
  // A confirmation the stock or the turnover buffer cannot cover: the
  // refusal, and the flags it was sent with, until the store chooses.
  const [stockRefusal, setStockRefusal] = useState<{
    refusal: StatusStockRefusal;
    sent: StatusStockOverrides;
  } | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [gateDialogOpen, setGateDialogOpen] = useState(false);
  const [pickupConfirmOpen, setPickupConfirmOpen] = useState(false);
  const [returnConfirmOpen, setReturnConfirmOpen] = useState(false);
  const [inspectionPromptOpen, setInspectionPromptOpen] = useState<"departure" | "return" | null>(
    null,
  );
  const [rejectionReason, setRejectionReason] = useState("");
  const [acknowledgeWarnings, setAcknowledgeWarnings] = useState(false);
  // Signing from the pickup warning goes back to the pickup confirmation when done.
  const [signDialog, setSignDialog] = useState<{ open: boolean; fromPickup: boolean }>({
    open: false,
    fromPickup: false,
  });

  const formatWarning = (warning: ActionWarning) => {
    const key = warning.key.replace("errors.", "");
    return tErrors(key, warning.params || {});
  };

  const showWarnings = (warnings: unknown, newStatus: ReservationStatus) => {
    if (!Array.isArray(warnings) || warnings.length === 0) {
      return;
    }

    const parsedWarnings: ActionWarning[] = warnings
      .filter(
        (warning): warning is ActionWarning =>
          Boolean(warning) &&
          typeof warning === "object" &&
          "key" in warning &&
          typeof (warning as { key?: unknown }).key === "string",
      )
      .map((warning) => ({
        key: warning.key,
        params: warning.params,
      }));

    if (parsedWarnings.length === 0) {
      return;
    }

    if (newStatus === "confirmed") {
      const tulipWarnings = parsedWarnings.filter((warning) =>
        warning.key.startsWith("errors.tulip"),
      );

      if (tulipWarnings.length > 0) {
        toastManager.add({
          title: tulipWarnings.map(formatWarning).join(" • "),
          type: "warning",
        });
      }

      const otherWarnings = parsedWarnings.filter(
        (warning) => !warning.key.startsWith("errors.tulip"),
      );
      if (otherWarnings.length > 0) {
        toastManager.add({
          title: otherWarnings.map(formatWarning).join(" • "),
          type: "warning",
        });
      }

      return;
    }

    toastManager.add({
      title: parsedWarnings.map(formatWarning).join(" • "),
      type: "warning",
    });
  };

  // Inspection prompts logic
  const shouldPromptDepartureInspection =
    inspectionEnabled && !hasDepartureInspection && inspectionMode !== "optional";
  const shouldPromptReturnInspection =
    inspectionEnabled && !hasReturnInspection && inspectionMode !== "optional";
  const inspectionRequired = inspectionMode === "required";

  // Calculate payment states
  const isRentalFullyPaid = rentalPaid >= rentalAmount;
  const isDepositFullyCollected = depositCollected >= depositAmount;
  const isDepositCovered = depositAmount === 0 || isDepositFullyCollected || hasActiveAuthorization;
  const rentalRemaining = Math.max(0, rentalAmount - rentalPaid);
  const depositRemaining = Math.max(0, depositAmount - depositCollected);
  const depositToReturn = depositCollected - depositReturned;

  // Determine warnings
  const hasPaymentWarning = !isRentalFullyPaid && status === "confirmed";
  const hasDepositWarning = !isDepositCovered && status === "confirmed";
  const hasContractWarning =
    !contractSigned && status === "confirmed" && contractSignatureMode !== "optional";
  // The store refuses the pickup until the customer signs: no "continue anyway".
  const isContractBlocking = hasContractWarning && contractSignatureMode === "required";
  // Not marked prepared: a warning only, as it is often prepared at the counter.
  const hasPreparationWarning =
    preparation !== null && preparation.preparedAt === null && status === "confirmed";
  const hasWarnings =
    hasPaymentWarning || hasDepositWarning || hasContractWarning || hasPreparationWarning;
  const needsAcknowledgement =
    hasPaymentWarning ||
    hasDepositWarning ||
    hasPreparationWarning ||
    (hasContractWarning && !isContractBlocking);
  const canSignInStore = !contractSigned && (status === "confirmed" || status === "ongoing");

  const updateStatusMutation = useMutation(
    orpc.dashboard.reservations.updateStatus.mutationOptions({
      onMutate: async (input) => {
        await queryClient.cancelQueries({
          queryKey: orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
        });

        const previous = queryClient.getQueryData(
          orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
        );

        queryClient.setQueryData(
          orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
          (current: any) => (current ? { ...current, status: input.status } : current),
        );

        return { previous };
      },
      onError: (_error, input, ctx) => {
        if (ctx?.previous) {
          queryClient.setQueryData(
            orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
            ctx.previous,
          );
        }
      },
    }),
  );

  const sendSignatureLinkMutation = useMutation(
    orpc.dashboard.reservations.sendReservationEmail.mutationOptions({
      onSuccess: () => invalidateReservationAll(queryClient, reservationId),
    }),
  );

  const cancelMutation = useMutation(
    orpc.dashboard.reservations.cancel.mutationOptions({
      onMutate: async (input) => {
        await queryClient.cancelQueries({
          queryKey: orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
        });

        const previous = queryClient.getQueryData(
          orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
        );

        queryClient.setQueryData(
          orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
          (current: any) => (current ? { ...current, status: "cancelled" } : current),
        );

        return { previous };
      },
      onError: (_error, input, ctx) => {
        if (ctx?.previous) {
          queryClient.setQueryData(
            orpc.dashboard.reservations.get.key({ input: { id: input.id } }),
            ctx.previous,
          );
        }
      },
    }),
  );

  const handleStatusChange = async (
    newStatus: StoreTargetStatus,
    reason?: string,
    overrides: StatusStockOverrides = {},
  ) => {
    const analyticsAction = getReservationStatusAnalyticsAction(newStatus);
    if (analyticsAction) {
      captureReservationActionStarted({
        reservationId,
        reservationStatus: status,
        action: analyticsAction,
        properties: { status_after: newStatus },
      });
    }

    setIsLoading(true);
    try {
      const result = await updateStatusMutation.mutateAsync({
        id: reservationId,
        status: newStatus,
        rejectionReason: reason,
        ...overrides,
      });

      const warnings =
        result && typeof result === "object" && "warnings" in result
          ? (result as any).warnings
          : undefined;
      showWarnings(warnings, newStatus);

      toastManager.add({ title: t("statusUpdated"), type: "success" });
      await invalidateReservationAll(queryClient, reservationId);
    } catch (error) {
      if (analyticsAction) {
        captureReservationActionFailed({
          reservationId,
          reservationStatus: status,
          action: analyticsAction,
          properties: { error_code: "status_update_failed", status_after: newStatus },
        });
      }
      const refusal = readStatusStockRefusal(error);
      const missingInspection = readInspectionRequiredRefusal(error);
      if (isReservationGateRefusal(error)) setGateDialogOpen(true);
      else if (isContractSignatureRequiredRefusal(error))
        toastManager.add({ title: tErrors("contractSignatureRequired"), type: "error" });
      // The store requires the inspection first: the team is taken to it.
      else if (missingInspection) {
        toastManager.add({ title: tErrors("inspectionRequired"), type: "error" });
        setInspectionPromptOpen(missingInspection);
      }
      // The stock, or the turnover buffer, is short: the store may confirm
      // anyway, from the dialog.
      else if (refusal) setStockRefusal({ refusal, sent: overrides });
      else {
        // Units the reservation holds cannot serve it: the store is told which.
        const unitConflict = readUnitConflictRefusal(error);
        toastManager.add({
          title: unitConflict
            ? tErrors("assignedUnitsConflict", { identifiers: unitConflict.identifiers })
            : tErrors("generic"),
          type: "error",
        });
      }
    } finally {
      setIsLoading(false);
      setAcknowledgeWarnings(false);
    }
  };

  const handleConfirmAnyway = async () => {
    if (!stockRefusal) return;
    const { refusal, sent } = stockRefusal;
    posthog.capture(CONFIRMED_ANYWAY_EVENT[refusal.kind], {
      ...reservationManagementAnalyticsBaseProperties,
      reservation_id: reservationId,
      shortfall_count: refusal.shortfalls.length,
      source: "reservation_confirmation",
      entry_point: "reservation_detail",
    });
    setStockRefusal(null);
    await handleStatusChange("confirmed", undefined, overridesAfter(refusal, sent));
  };

  const handleReject = async () => {
    await handleStatusChange("rejected", rejectionReason || undefined);
    setRejectDialogOpen(false);
    setRejectionReason("");
  };

  const handleCancel = async () => {
    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.cancelReservation,
    });
    setIsLoading(true);
    try {
      await cancelMutation.mutateAsync({ id: reservationId });
      toastManager.add({ title: t("reservationCancelled"), type: "success" });
      await invalidateReservationAll(queryClient, reservationId);
    } catch {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action: reservationAnalyticsActions.cancelReservation,
        properties: { error_code: "cancel_failed" },
      });
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsLoading(false);
      setCancelDialogOpen(false);
    }
  };

  const handlePickup = async () => {
    await handleStatusChange("ongoing");
    setPickupConfirmOpen(false);
  };

  const handleReturn = async () => {
    await handleStatusChange("completed");
    setReturnConfirmOpen(false);
  };

  const handlePickupIntent = () => {
    if (shouldPromptDepartureInspection) {
      setInspectionPromptOpen("departure");
    } else if (hasWarnings) {
      setPickupConfirmOpen(true);
    } else {
      void handlePickup();
    }
  };

  const openSignInStore = (fromPickup: boolean) => {
    if (fromPickup) setPickupConfirmOpen(false);
    setSignDialog({ open: true, fromPickup });
  };

  // The contract email asks an unsigned customer to sign, through a link that signs them in.
  const sendSignatureLink = async () => {
    try {
      await sendSignatureLinkMutation.mutateAsync({
        reservationId,
        payload: { templateId: "contract" },
      });
      toastManager.add({ title: t("contract.signatureLinkSent"), type: "success" });
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    }
  };

  const handleSignDialogChange = (open: boolean) => {
    setSignDialog((current) => ({ ...current, open }));
    if (!open && signDialog.fromPickup) {
      setAcknowledgeWarnings(false);
      setPickupConfirmOpen(true);
    }
  };

  const contractActionClassName =
    "text-[11px] font-medium underline underline-offset-2 hover:text-amber-700 disabled:opacity-50 dark:hover:text-amber-300";

  const renderContractUnsignedRow = () => (
    <div className="space-y-1 text-amber-600 dark:text-amber-400">
      <div className="flex items-center gap-1.5">
        <FileClock className="h-3 w-3 shrink-0" />
        <p className="text-[11px]">{t("smartActions.contractUnsigned")}</p>
      </div>
      {!readOnly && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 pl-[18px]">
          <button
            type="button"
            className={contractActionClassName}
            onClick={() => openSignInStore(false)}
          >
            {t("contract.signInStore")}
          </button>
          <button
            type="button"
            className={contractActionClassName}
            disabled={sendSignatureLinkMutation.isPending}
            onClick={() => void sendSignatureLink()}
          >
            {t("contract.sendSignatureLink")}
          </button>
        </div>
      )}
    </div>
  );

  const handleReturnIntent = () => {
    if (shouldPromptReturnInspection) {
      setInspectionPromptOpen("return");
    } else {
      setReturnConfirmOpen(true);
    }
  };

  const canCancel = !["cancelled", "completed", "rejected", "declined"].includes(status);

  // Render based on status
  const renderContent = () => {
    switch (status) {
      case "pending":
        if (hasOnlinePaymentPending) {
          return (
            <Card className="border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-blue-100 dark:bg-blue-900/50">
                    <Loader2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 animate-spin" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">{t("paymentPendingCard.title")}</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("paymentPendingCard.description")}
                </p>
                {canCancel && (
                  <button
                    className="w-full text-xs text-muted-foreground hover:text-destructive transition-colors pt-1"
                    onClick={() => setCancelDialogOpen(true)}
                    disabled={readOnly || isLoading}
                  >
                    {t("cancelReservation")}
                  </button>
                )}
              </CardContent>
            </Card>
          );
        }

        return (
          <Card className="border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-amber-100 dark:bg-amber-900/50">
                  <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t("pendingCard.title")}</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t("pendingCard.description")}</p>
              <div className="space-y-2">
                <Button
                  disabled={readOnly}
                  variant="default"
                  className="w-full"
                  onClick={() => handleStatusChange("confirmed")}
                  isPending={isLoading}
                >
                  <CheckCircle data-slot="icon" />
                  {t("acceptRequest")}
                </Button>
                <Button
                  variant="destructive"
                  className="w-full"
                  onClick={() => setRejectDialogOpen(true)}
                  disabled={readOnly || isLoading}
                >
                  <XCircle className="mr-2 h-3.5 w-3.5" />
                  {t("rejectRequest")}
                </Button>
              </div>
              {canCancel && (
                <div className="pt-2 border-t mt-3">
                  <button
                    className="w-full text-xs text-muted-foreground hover:text-destructive transition-colors"
                    onClick={() => setCancelDialogOpen(true)}
                    disabled={readOnly || isLoading}
                  >
                    {t("cancelReservation")}
                  </button>
                </div>
              )}
            </CardContent>
          </Card>
        );

      case "confirmed":
        return (
          <Card className="border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-blue-100 dark:bg-blue-900/50">
                  <CheckCircle className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t("confirmedCard.title")}</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("confirmedCard.pickupOn", {
                  date: formatStoreDate(startDate, timezone, "SHORT_DATETIME", formatLocale),
                })}
              </p>

              {preparation && (
                <ReservationPreparationRow
                  reservationId={reservationId}
                  preparation={preparation}
                  readOnly={readOnly}
                />
              )}

              <Button
                disabled={readOnly}
                className="w-full"
                onClick={handlePickupIntent}
                isPending={isLoading}
              >
                <ArrowUpRight data-slot="icon" />
                {t("actions.markPickedUp")}
              </Button>

              {/* Inline warnings */}
              {(hasPaymentWarning || hasDepositWarning) && (
                <div className="space-y-1.5 pt-1">
                  {hasPaymentWarning && (
                    <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <CreditCard className="h-3 w-3 shrink-0" />
                      <p className="text-[11px]">
                        {t("smartActions.paymentIncomplete", {
                          remaining: formatCurrency(rentalRemaining, currency, formatLocale),
                        })}
                      </p>
                    </div>
                  )}
                  {hasDepositWarning && (
                    <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <Shield className="h-3 w-3 shrink-0" />
                      <p className="text-[11px]">
                        {t("smartActions.depositNotCollected", {
                          amount: formatCurrency(depositRemaining, currency, formatLocale),
                        })}
                      </p>
                    </div>
                  )}
                </div>
              )}
              {canSignInStore && renderContractUnsignedRow()}

              {canCancel && (
                <div className="pt-2 border-t mt-3">
                  <button
                    className="w-full text-xs text-muted-foreground hover:text-destructive transition-colors"
                    onClick={() => setCancelDialogOpen(true)}
                    disabled={readOnly || isLoading}
                  >
                    {t("cancelReservation")}
                  </button>
                </div>
              )}
            </CardContent>
          </Card>
        );

      case "ongoing":
        return (
          <Card className="border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/50">
                  <Package className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t("ongoingCard.title")}</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("ongoingCard.returnOn", {
                  date: formatStoreDate(endDate, timezone, "SHORT_DATETIME", formatLocale),
                })}
              </p>

              <Button
                disabled={readOnly}
                className="w-full"
                onClick={handleReturnIntent}
                isPending={isLoading}
              >
                <ArrowDownRight data-slot="icon" />
                {t("actions.markReturned")}
              </Button>

              {onPartialReturn && (
                <Button
                  variant="outline"
                  disabled={readOnly || isLoading}
                  className="w-full"
                  onClick={onPartialReturn}
                >
                  <PackageMinus data-slot="icon" />
                  {t("partialReturn.action")}
                </Button>
              )}

              {canSignInStore && <div className="pt-1">{renderContractUnsignedRow()}</div>}

              {canCancel && (
                <div className="pt-2 border-t mt-3">
                  <button
                    className="w-full text-xs text-muted-foreground hover:text-destructive transition-colors"
                    onClick={() => setCancelDialogOpen(true)}
                    disabled={readOnly || isLoading}
                  >
                    {t("cancelReservation")}
                  </button>
                </div>
              )}
            </CardContent>
          </Card>
        );

      case "completed":
        return (
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center shrink-0">
                  <CheckCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t("completedCard.title")}</p>
                  <p className="text-xs text-muted-foreground">{t("completedCard.description")}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        );

      case "cancelled":
        return (
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center shrink-0">
                  <Ban className="h-4 w-4 text-red-600 dark:text-red-400" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t("cancelledCard.title")}</p>
                  <p className="text-xs text-muted-foreground">{t("cancelledCard.description")}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        );

      case "rejected":
        return (
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center shrink-0">
                  <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t("rejectedCard.title")}</p>
                  <p className="text-xs text-muted-foreground">{t("rejectedCard.description")}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        );

      case "quote":
        return (
          <Card className="border-violet-200 dark:border-violet-800 bg-violet-50/50 dark:bg-violet-950/20">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-violet-100 dark:bg-violet-900/50">
                  <Clock className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t("quoteCard.title")}</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t("quoteCard.description")}</p>
              <div className="space-y-2">
                <Button
                  disabled={readOnly}
                  variant="default"
                  className="w-full"
                  onClick={() => handleStatusChange("confirmed")}
                  isPending={isLoading}
                >
                  <CheckCircle data-slot="icon" />
                  {t("quoteCard.confirm")}
                </Button>
              </div>
              {canCancel && (
                <div className="pt-2 border-t mt-3">
                  <button
                    className="w-full text-xs text-muted-foreground hover:text-destructive transition-colors"
                    onClick={() => setCancelDialogOpen(true)}
                    disabled={readOnly || isLoading}
                  >
                    {t("cancelReservation")}
                  </button>
                </div>
              )}
            </CardContent>
          </Card>
        );

      case "declined":
        return (
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                  <XCircle className="h-4 w-4 text-slate-600 dark:text-slate-400" />
                </div>
                <div>
                  <p className="text-sm font-medium">{t("declinedCard.title")}</p>
                  <p className="text-xs text-muted-foreground">{t("declinedCard.description")}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        );

      default:
        return null;
    }
  };

  return (
    <>
      {renderContent()}

      <MobileReservationQuickActions
        reservationId={reservationId}
        status={status}
        rentalRemaining={rentalRemaining}
        hasOnlinePaymentPending={hasOnlinePaymentPending}
        currency={currency}
        disabled={readOnly || isLoading}
        onRecordPayment={onRecordPayment}
        onPartialReturn={onPartialReturn}
        onStatusAction={
          status === "confirmed"
            ? handlePickupIntent
            : status === "ongoing"
              ? handleReturnIntent
              : () => handleStatusChange("confirmed")
        }
      />

      {/* Reject Dialog */}
      <Dialog open={rejectDialogOpen} onOpenChange={setRejectDialogOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>{t("rejectDialog.title")}</DialogTitle>
            <DialogDescription>{t("rejectDialog.description")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-2">
              <Label htmlFor="rejection-reason">{t("rejectDialog.reasonLabel")}</Label>
              <Textarea
                id="rejection-reason"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder={t("rejectDialog.reasonPlaceholder")}
                rows={3}
              />
              <p className="text-xs text-muted-foreground">{t("rejectDialog.reasonHint")}</p>
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button
              disabled={readOnly}
              variant="outline"
              onClick={() => setRejectDialogOpen(false)}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              disabled={readOnly}
              variant="destructive"
              onClick={handleReject}
              isPending={isLoading}
            >
              {t("rejectRequest")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Cancel Dialog */}
      <AlertDialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("cancelConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("cancelConfirmDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button disabled={readOnly} variant="outline" />}>
              {tCommon("back")}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button disabled={readOnly} variant="destructive" />}
              onClick={handleCancel}
            >
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("cancelReservation")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Pickup Confirmation with Warnings */}
      <Dialog open={pickupConfirmOpen} onOpenChange={setPickupConfirmOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              {t("smartActions.pickupConfirmTitle")}
            </DialogTitle>
            <DialogDescription>{t("smartActions.pickupConfirmDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-4">
              {/* Warnings Box */}
              {hasWarnings && (
                <div className="p-4 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 space-y-3">
                  {hasContractWarning && (
                    <div className="flex items-start gap-3">
                      <div className="p-1.5 rounded-full bg-amber-100 dark:bg-amber-900/50 shrink-0">
                        <FileClock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      </div>
                      <div className="space-y-2">
                        <div>
                          <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                            {t("smartActions.warningContractTitle")}
                          </p>
                          <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                            {isContractBlocking
                              ? t("smartActions.warningContractRequiredDescription")
                              : t("smartActions.warningContractDescription")}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={readOnly}
                          onClick={() => openSignInStore(true)}
                        >
                          {t("contract.signInStore")}
                        </Button>
                      </div>
                    </div>
                  )}

                  {hasPaymentWarning && (
                    <div className="flex items-start gap-3">
                      <div className="p-1.5 rounded-full bg-amber-100 dark:bg-amber-900/50 shrink-0">
                        <CreditCard className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                          {t("smartActions.warningPaymentTitle")}
                        </p>
                        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                          {t("smartActions.warningPaymentDescription", {
                            paid: formatCurrency(rentalPaid, currency, formatLocale),
                            total: formatCurrency(rentalAmount, currency, formatLocale),
                            remaining: formatCurrency(rentalRemaining, currency, formatLocale),
                          })}
                        </p>
                      </div>
                    </div>
                  )}

                  {hasDepositWarning && (
                    <div className="flex items-start gap-3">
                      <div className="p-1.5 rounded-full bg-amber-100 dark:bg-amber-900/50 shrink-0">
                        <Shield className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                          {t("smartActions.warningDepositTitle")}
                        </p>
                        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                          {t("smartActions.warningDepositDescription", {
                            amount: formatCurrency(depositRemaining, currency, formatLocale),
                          })}
                        </p>
                      </div>
                    </div>
                  )}

                  {hasPreparationWarning && (
                    <div className="flex items-start gap-3">
                      <div className="p-1.5 rounded-full bg-amber-100 dark:bg-amber-900/50 shrink-0">
                        <PackageOpen className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
                          {t("smartActions.warningPreparationTitle")}
                        </p>
                        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                          {t("smartActions.warningPreparationDescription")}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Acknowledgment checkbox */}
              {needsAcknowledgement && (
                <div className="flex items-start space-x-3">
                  <Checkbox
                    id="acknowledge-pickup"
                    checked={acknowledgeWarnings}
                    onCheckedChange={(checked) => setAcknowledgeWarnings(checked === true)}
                  />
                  <label
                    htmlFor="acknowledge-pickup"
                    className="text-sm text-muted-foreground leading-tight cursor-pointer"
                  >
                    {hasContractWarning && !isContractBlocking
                      ? t("smartActions.acknowledgePickupWithoutSignature")
                      : t("smartActions.acknowledgePickupWarnings")}
                  </label>
                </div>
              )}
            </div>
          </DialogPanel>

          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              disabled={readOnly}
              variant="outline"
              onClick={() => setPickupConfirmOpen(false)}
              className="sm:flex-1"
            >
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={handlePickup}
              isPending={isLoading}
              disabled={
                readOnly || isContractBlocking || (needsAcknowledgement && !acknowledgeWarnings)
              }
              className={cn(
                "sm:flex-1",
                needsAcknowledgement && acknowledgeWarnings && !isContractBlocking
                  ? "bg-amber-600 hover:bg-amber-700 text-white"
                  : "",
              )}
            >
              <ArrowUpRight data-slot="icon" />
              {t("smartActions.confirmPickup")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Return Confirmation */}
      <Dialog open={returnConfirmOpen} onOpenChange={setReturnConfirmOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowDownRight className="h-5 w-5 text-blue-500" />
              {t("smartActions.returnConfirmTitle")}
            </DialogTitle>
            <DialogDescription>{t("smartActions.returnConfirmDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-4">
              {/* Status summary */}
              <div className="p-4 rounded-lg bg-muted/50 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{t("payment.rental")}</span>
                  <span
                    className={cn(
                      "font-medium",
                      isRentalFullyPaid ? "text-emerald-600" : "text-amber-600",
                    )}
                  >
                    {isRentalFullyPaid
                      ? t("smartActions.fullyPaid")
                      : t("smartActions.partiallyPaid", {
                          paid: formatCurrency(rentalPaid, currency, formatLocale),
                          total: formatCurrency(rentalAmount, currency, formatLocale),
                        })}
                  </span>
                </div>

                {depositAmount > 0 && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{t("payment.deposit")}</span>
                    <span
                      className={cn(
                        "font-medium",
                        isDepositCovered ? "text-emerald-600" : "text-amber-600",
                      )}
                    >
                      {isDepositFullyCollected
                        ? `${formatCurrency(depositCollected, currency, formatLocale)} ${t("smartActions.collected")}`
                        : hasActiveAuthorization
                          ? t("smartActions.authorized")
                          : t("smartActions.notCollected")}
                    </span>
                  </div>
                )}

                {depositToReturn > 0 && (
                  <div className="flex items-center justify-between text-sm pt-2 border-t">
                    <span className="text-muted-foreground">
                      {t("smartActions.toReturnToCustomer")}
                    </span>
                    <span className="font-medium text-blue-600">
                      {formatCurrency(depositToReturn, currency, formatLocale)}
                    </span>
                  </div>
                )}
              </div>

              <p className="text-sm text-muted-foreground">{t("smartActions.returnQuestion")}</p>
            </div>
          </DialogPanel>

          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              disabled={readOnly}
              variant="outline"
              onClick={() => setReturnConfirmOpen(false)}
              className="sm:flex-1"
            >
              {tCommon("cancel")}
            </Button>
            <Button
              disabled={readOnly}
              onClick={handleReturn}
              isPending={isLoading}
              className="sm:flex-1"
            >
              <CheckCircle data-slot="icon" />
              {t("smartActions.confirmReturn")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Inspection Prompt Dialog */}
      <Dialog open={!!inspectionPromptOpen} onOpenChange={() => setInspectionPromptOpen(null)}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-primary" />
              {inspectionPromptOpen === "departure"
                ? tInspection("smartActions.departureInspectionTitle")
                : tInspection("smartActions.returnInspectionTitle")}
            </DialogTitle>
            <DialogDescription>
              {inspectionRequired
                ? tInspection("smartActions.inspectionRequiredDescription")
                : tInspection("smartActions.inspectionRecommendedDescription")}
            </DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="p-4 rounded-lg border border-primary/20 bg-primary/5 space-y-3">
              <div className="flex items-start gap-3">
                <div className="p-1.5 rounded-full bg-primary/10 shrink-0">
                  <ClipboardCheck className="h-4 w-4 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium">
                    {inspectionPromptOpen === "departure"
                      ? tInspection("smartActions.departureInspectionBenefit")
                      : tInspection("smartActions.returnInspectionBenefit")}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {tInspection("smartActions.inspectionDuration")}
                  </p>
                </div>
              </div>
            </div>
          </DialogPanel>

          <DialogFooter className="flex-col sm:flex-row gap-2">
            {!inspectionRequired && (
              <Button
                disabled={readOnly}
                variant="outline"
                onClick={() => {
                  setInspectionPromptOpen(null);
                  if (inspectionPromptOpen === "departure") {
                    if (hasWarnings) {
                      setPickupConfirmOpen(true);
                    } else {
                      handlePickup();
                    }
                  } else {
                    setReturnConfirmOpen(true);
                  }
                }}
                className="sm:flex-1"
              >
                {inspectionPromptOpen === "departure"
                  ? t("smartActions.skipInspectionPickup")
                  : t("smartActions.skipInspectionReturn")}
              </Button>
            )}
            <Button
              disabled={readOnly}
              render={
                <Link
                  href={`/dashboard/reservations/${reservationId}/inspection/${inspectionPromptOpen}`}
                />
              }
              className="sm:flex-1"
            >
              <ClipboardCheck className="mr-2 h-4 w-4" />
              {tInspection("smartActions.startInspection")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <ContractInStoreSignDialog
        open={signDialog.open}
        onOpenChange={handleSignDialogChange}
        reservationId={reservationId}
        customerName={customerName}
      />

      <ReservationGateDialog open={gateDialogOpen} onOpenChange={setGateDialogOpen} />

      <ReservationOverbookingDialog
        open={stockRefusal !== null}
        onOpenChange={(open) => {
          if (!open) setStockRefusal(null);
        }}
        shortfalls={stockRefusal?.refusal.shortfalls ?? []}
        intent={stockRefusal?.refusal.kind === "buffer" ? "confirmPastBuffer" : "confirm"}
        isPending={isLoading}
        onConfirm={handleConfirmAnyway}
      />
    </>
  );
}

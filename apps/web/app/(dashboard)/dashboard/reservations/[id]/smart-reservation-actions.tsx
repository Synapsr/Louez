"use client";

import { toastManager } from "@louez/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  CheckCircle,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileClock,
  FileText,
  Package,
  PackageMinus,
  PenLine,
  Send,
  Shield,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePostHog } from "posthog-js/react";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogPanel,
  AlertDialogTitle,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Spinner,
} from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import type { ContractSignatureMode } from "@louez/types";
import { cn } from "@louez/utils";

import { ReservationGateDialog } from "@/components/dashboard/reservation-gate-dialog";
import { ReservationOverbookingDialog } from "@/components/dashboard/reservation-overbooking-dialog";
import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { getStoreDay } from "@/lib/dashboard/util.store-day";
import { getPendingUrgency } from "@/lib/dashboard/util.pending-urgency";
import { generateInvoiceForReservation } from "@/lib/invoicing/actions";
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

import { ActionChecklist, ActionChecklistItem } from "./action-checklist";
import { ContractInStoreSignDialog } from "./contract-in-store-sign-dialog";
import { MobileReservationQuickActions } from "./mobile-reservation-quick-actions";
import { PickupConfirmDialog } from "./pickup-confirm-dialog";
import { RejectRequestDialog } from "./reject-request-dialog";
import {
  ReservationPreparationRow,
  type ReservationPreparation,
} from "./reservation-preparation-row";
import { ReturnConfirmDialog } from "./return-confirm-dialog";
import { useReservationMoney } from "./use-reservation-money";
import type { PaymentActionKind, PaymentActionOutcome } from "./util.payment-action";
import { getPickupChecklist } from "./util.pickup-checklist";
import {
  readReservationLinkAction,
  withoutReservationLinkAction,
} from "./util.reservation-link-action";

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
  /** The customer's own note, shown again at the pickup. */
  customerNote?: string | null;
  /** When the request came in: "Demandée il y a 5 minutes". */
  createdAt: Date;
  // Closing: what the payments say once the rental is back
  damageFees: number;
  /** The deposit held: collected, less what was given back. */
  depositHeld: number;
  /** The deposit held less the damages, as "Restituer la caution" suggests it. */
  depositStillToReturn: number;
  invoiceCount: number;
  canGenerateInvoice: boolean;
  /**
   * Opens one of the payments card's own dialogs (amount prefilled), and
   * calls back with how it closed.
   */
  onPaymentAction: (
    kind: PaymentActionKind,
    amount?: number,
    onClosed?: (outcome: PaymentActionOutcome) => void,
  ) => void;
  /** Given while something can come back in part: opens the partial return. */
  onPartialReturn?: () => void;
}

/** The home's tones for how soon a request starts (`PendingListItem`). */
const URGENCY_TONE = {
  past: "text-muted-foreground",
  today: "text-reservation-rejected-text",
  tomorrow: "text-reservation-rejected-text",
  soon: "text-warning-ink",
} as const;

/** Where the mobile bar's "2 points avant le retrait" scrolls to. */
export const RESERVATION_ACTION_CARD_ID = "reservation-action-card";

/**
 * The status card's cover: a band of the status's Matière Ciel along the top
 * (concentric with the card, 16 − 8px), the status icon on a white key
 * straddling its lower edge, aligned with the card's text. The words stay
 * on the white card: no text on the ciel. `data-status-cover` names the
 * status (a payment being processed counts as pending), so a dev stylesheet
 * can swap the covers per status; it changes nothing on its own.
 */
function StatusCover({
  status,
  light,
  icon,
}: {
  status: ReservationStatus;
  light: string;
  icon: ReactNode;
}) {
  return (
    <div aria-hidden className="relative m-m mb-zero h-16 shrink-0">
      {/* The ciel clipped to its rounded band; the key sits outside it. */}
      <span
        data-status-cover={status}
        className={cn("sky absolute inset-0 overflow-hidden corner-m", light)}
      />
      <IconTile size="xl" variant="key" className="absolute start-2 -bottom-6 sm:start-4">
        {icon}
      </IconTile>
    </div>
  );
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
  customerNote,
  createdAt,
  damageFees,
  depositHeld,
  depositStillToReturn,
  invoiceCount,
  canGenerateInvoice,
  onPaymentAction,
  onPartialReturn,
  readOnly = false,
}: SmartReservationActionsProps) {
  const t = useTranslations("dashboard.reservations");
  const tInspection = useTranslations("dashboard.settings.inspection");
  const tCommon = useTranslations("common");
  const tHomePending = useTranslations("dashboard.home.pending");
  const tErrors = useTranslations("errors");
  const { intl: formatLocale } = useFormatLocale();
  const money = useReservationMoney(currency);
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
  const [acknowledgeWarnings, setAcknowledgeWarnings] = useState(false);
  const [isGeneratingInvoice, startInvoiceGeneration] = useTransition();
  const router = useRouter();
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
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

  // What the pickup still lacks: the action card, its dialog and the mobile bar
  // read the same list, amounts counted in whole cents.
  const pickup = getPickupChecklist({
    rentalAmount,
    rentalPaid,
    depositAmount,
    depositCollected,
    hasActiveAuthorization,
    contractSigned,
    contractSignatureMode,
    notPrepared: preparation !== null && preparation.preparedAt === null,
  });
  const isRentalFullyPaid = pickup.rental.done;
  const rentalRemaining = pickup.rental.remaining;
  const depositRemaining = pickup.deposit.remaining;
  const hasWarnings = status === "confirmed" && pickup.hasWarnings;
  const canSignInStore = !contractSigned && (status === "confirmed" || status === "ongoing");
  // The card lists the contract when the store asks for it, or while it is unsigned.
  const showContractLine = pickup.contract.shown || !contractSigned;
  const departureInspectionPending = inspectionEnabled && !hasDepartureInspection;
  // "2 points avant le retrait": the card's lines still to tick.
  const pickupPointsLeft =
    status === "confirmed"
      ? [
          showContractLine && !contractSigned,
          pickup.rental.shown && !pickup.rental.done,
          pickup.deposit.shown && !pickup.deposit.done,
          departureInspectionPending,
        ].filter(Boolean).length
      : 0;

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
      return true;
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
      return false;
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

  const handleReject = async (reason: string | undefined) => {
    await handleStatusChange("rejected", reason);
    setRejectDialogOpen(false);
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
      setCancelDialogOpen(false);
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
    }
  };

  const handlePickup = async () => {
    await handleStatusChange("ongoing");
    setPickupConfirmOpen(false);
  };

  // Back in good condition: the deposit held goes back next, as after damages.
  const handleReturn = async () => {
    const returned = await handleStatusChange("completed");
    setReturnConfirmOpen(false);
    if (returned && depositHeld > 0) onPaymentAction("depositReturn");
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

  // A payment recorded from the pickup dialog comes back to it, its block ticked.
  const recordFromPickup = (kind: "rental" | "deposit", amount: number) => {
    setPickupConfirmOpen(false);
    onPaymentAction(kind, amount, () => setPickupConfirmOpen(true));
  };

  // "Déclarer des dommages" on the return: the damage first (the server takes it
  // on a rental still out), then the return, then the deposit back with the
  // damage taken off. Closing the damage dialog unsaved goes back to the return.
  const handleReturnWithDamage = () => {
    setReturnConfirmOpen(false);
    onPaymentAction("damage", undefined, (outcome) => {
      if (!outcome.done) {
        setReturnConfirmOpen(true);
        return;
      }
      void handleStatusChange("completed").then((returned) => {
        if (returned && depositHeld > 0) onPaymentAction("depositReturn");
      });
    });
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

  const handleReturnIntent = () => {
    if (shouldPromptReturnInspection) {
      setInspectionPromptOpen("return");
    } else {
      setReturnConfirmOpen(true);
    }
  };

  const handleGenerateInvoice = () =>
    startInvoiceGeneration(async () => {
      const result = await generateInvoiceForReservation(reservationId);
      if (result.status === "error") {
        toastManager.add({ title: t("invoiceDocuments.generationError"), type: "error" });
        return;
      }
      toastManager.add({ title: t("invoiceDocuments.generationSuccess"), type: "success" });
      router.refresh();
    });

  // A link from the list ("Enregistrer 142,05 €", "Déclarer des dommages") lands
  // here with what to open; once run, it leaves the address.
  const linkActionRun = useRef(false);
  useEffect(() => {
    if (readOnly || linkActionRun.current) return;
    linkActionRun.current = true;
    const action = readReservationLinkAction(window.location.search);
    if (!action) return;
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${withoutReservationLinkAction(window.location.search)}`,
    );
    if (action === "damage") {
      if (status === "ongoing") handleReturnWithDamage();
      else onPaymentAction("damage");
    } else {
      onPaymentAction(action, action === "rental" ? rentalRemaining : depositRemaining);
    }
    // Runs once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const recordButton = (kind: "rental" | "deposit", amount: number) => (
    <Button
      size="sm"
      variant="outline"
      touch
      disabled={readOnly}
      onClick={() => onPaymentAction(kind, amount)}
    >
      {t("payment.record")}
    </Button>
  );

  const contractLine = (
    <ActionChecklistItem
      done={contractSigned}
      icon={FileClock}
      label={contractSigned ? t("contract.signedBadge") : t("smartActions.contractUnsigned")}
      actionBelow
      action={
        canSignInStore && !readOnly ? (
          <>
            <Button
              size="sm"
              variant="outline"
              touch
              onClick={() => openSignInStore(false)}
            >
              <PenLine data-slot="icon" />
              {t("contract.signInStore")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              touch
              isPending={sendSignatureLinkMutation.isPending}
              onClick={() => void sendSignatureLink()}
            >
              <Send data-slot="icon" />
              {t("contract.sendSignatureLink")}
            </Button>
          </>
        ) : undefined
      }
    />
  );

  const rentalLine = (
    <ActionChecklistItem
      done={isRentalFullyPaid}
      icon={CreditCard}
      // Short: what it is, then what is left on its own line.
      label={
        isRentalFullyPaid
          ? `${t("payment.rental")} · ${t("smartActions.fullyPaid")}`
          : t("payment.rental")
      }
      detail={
        isRentalFullyPaid
          ? undefined
          : t("payment.rentalRemaining", { formattedAmount: money(rentalRemaining) })
      }
      action={recordButton("rental", rentalRemaining)}
    />
  );

  const canCancel = !["cancelled", "completed", "rejected", "declined"].includes(status);

  // The way out, under the way forward: a real button, quiet beside the
  // filled one, no rule between them.
  const cancelLink = canCancel && (
    <Button
      type="button"
      variant="outline"
      className="w-full text-muted-foreground hover:text-destructive"
      onClick={() => setCancelDialogOpen(true)}
      disabled={readOnly || isLoading}
    >
      <XCircle data-slot="icon" />
      {t("cancelReservation")}
    </Button>
  );

  const storeDay = getStoreDay(now, timezone);
  const urgency = status === "pending" ? getPendingUrgency(storeDay, startDate) : null;

  // Render based on status. Each card opens on its status's Matière Ciel, a
  // band with the status icon on a white key (`StatusCover`); the words stay
  // on the white card below.
  const renderContent = () => {
    switch (status) {
      case "pending":
        if (hasOnlinePaymentPending) {
          return (
            <Card>
              <StatusCover
                status="pending"
                light="sky-ciel-bleu"
                icon={<Spinner className="h-4 w-4" />}
              />
              <CardContent className="space-y-xl pt-[calc(var(--space-xxl)*1.5)]">
                <div className="flex items-center gap-l">
                  <div>
                    <p className="text-body-l font-heavy">
                      {t("paymentPendingCard.title")}
                    </p>
                    <p className="mt-xxs text-body-m text-muted-foreground">
                      {t("paymentPendingCard.description")}
                    </p>
                  </div>
                </div>
                {cancelLink}
              </CardContent>
            </Card>
          );
        }

        return (
          <Card>
            <StatusCover
              status="pending"
              light="sky-ciel-ambre"
              icon={<Clock className="h-4 w-4" />}
            />
            <CardContent className="space-y-xl pt-[calc(var(--space-xxl)*1.5)]">
              <div className="flex items-center gap-l">
                <div>
                  <p className="text-body-l font-heavy">{t("pendingCard.title")}</p>
                  <p className="mt-xxs text-body-m text-muted-foreground">
                    {t("pendingCard.description")}
                  </p>
                  {/* When it came in and how soon it starts, as the home's list says it. */}
                  <p className="mt-xs text-body-m text-muted-foreground" suppressHydrationWarning>
                    {tHomePending("requested", { relative: format.relativeTime(createdAt, now) })}
                    {urgency && (
                      <>
                        <span aria-hidden className="text-muted-foreground/60">
                          {" · "}
                        </span>
                        <span className={cn("font-heavy", URGENCY_TONE[urgency.kind])}>
                          {urgency.kind === "soon"
                            ? tHomePending("urgency.soon", { count: urgency.days })
                            : tHomePending(`urgency.${urgency.kind}`)}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="space-y-m">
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
                  <XCircle className="mr-m h-3.5 w-3.5" />
                  {t("rejectRequest")}
                </Button>
              </div>
              <p className="text-center text-body-s text-muted-foreground">{t("pendingCard.notified")}</p>
            </CardContent>
          </Card>
        );

      case "confirmed":
        return (
          <Card>
            <StatusCover
              status="confirmed"
              light="sky-ciel-jade"
              icon={<CheckCircle className="h-4 w-4" />}
            />
            <CardContent className="space-y-xl pt-[calc(var(--space-xxl)*1.5)]">
              <div className="flex items-center gap-l">
                <div>
                  <p className="text-body-l font-heavy">{t("confirmedCard.title")}</p>
                  <p className="mt-xxs text-body-m text-muted-foreground">
                    {t("confirmedCard.pickupOn", {
                      date: formatStoreDate(startDate, timezone, "SHORT_DATETIME", formatLocale),
                    })}
                  </p>
                </div>
              </div>

              <ActionChecklist title={t("confirmedCard.beforePickup")}>
                {showContractLine && contractLine}
                {pickup.rental.shown && rentalLine}
                {pickup.deposit.shown && (
                  <ActionChecklistItem
                    done={pickup.deposit.done}
                    icon={Shield}
                    label={
                      !pickup.deposit.done
                        ? t("payment.deposit")
                        : pickup.deposit.authorized
                          ? `${t("payment.deposit")} · ${t("smartActions.authorized")}`
                          : t("payment.depositCollected")
                    }
                    detail={
                      pickup.deposit.done
                        ? undefined
                        : t("payment.depositRemaining", {
                            formattedAmount: money(depositRemaining),
                          })
                    }
                    action={recordButton("deposit", depositRemaining)}
                  />
                )}
                {inspectionEnabled && (
                  <ActionChecklistItem
                    done={hasDepartureInspection}
                    icon={ClipboardCheck}
                    label={`${tInspection("title")} · ${tInspection("types.departure")}`}
                    action={
                      <Button
                        size="sm"
                        variant="outline"
                        touch
                        disabled={readOnly}
                        render={
                          readOnly ? undefined : (
                            <Link href={`/dashboard/reservations/${reservationId}/inspection/departure`} />
                          )
                        }
                      >
                        {tInspection("card.start")}
                      </Button>
                    }
                  />
                )}
              </ActionChecklist>

              {preparation && (
                <ReservationPreparationRow
                  reservationId={reservationId}
                  preparation={preparation}
                  readOnly={readOnly}
                />
              )}

              {/* The way forward and the way out, one block. */}
              <div className="space-y-m">
                <Button
                  disabled={readOnly}
                  className="w-full"
                  onClick={handlePickupIntent}
                  isPending={isLoading}
                >
                  <ArrowUpRight data-slot="icon" />
                  {t("actions.markPickedUp")}
                </Button>
                {cancelLink}
              </div>
            </CardContent>
          </Card>
        );

      case "ongoing": {
        const depositOwed = pickup.deposit.shown && !pickup.deposit.done;
        const showChecklist = canSignInStore || rentalRemaining > 0 || depositOwed;
        return (
          <Card>
            <StatusCover
              status="ongoing"
              light="sky-ciel-bleu"
              icon={<Package className="h-4 w-4" />}
            />
            <CardContent className="space-y-xl pt-[calc(var(--space-xxl)*1.5)]">
              <div className="flex items-center gap-l">
                <div>
                  <p className="text-body-l font-heavy">{t("ongoingCard.title")}</p>
                  <p className="mt-xxs text-body-m text-muted-foreground">
                    {t("ongoingCard.returnOn", {
                      date: formatStoreDate(endDate, timezone, "SHORT_DATETIME", formatLocale),
                    })}
                  </p>
                </div>
              </div>

              {showChecklist && (
                <ActionChecklist>
                  {canSignInStore && contractLine}
                  {rentalRemaining > 0 && rentalLine}
                  {/* The deposit only while still to collect; once held, the return
                      dialog says what goes back. */}
                  {depositOwed && (
                    <ActionChecklistItem
                      done={false}
                      icon={Shield}
                      label={t("payment.deposit")}
                      detail={t("payment.depositRemaining", {
                        formattedAmount: money(depositRemaining),
                      })}
                      action={recordButton("deposit", depositRemaining)}
                    />
                  )}
                </ActionChecklist>
              )}

              <div className="space-y-m">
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
                {cancelLink}
              </div>
            </CardContent>
          </Card>
        );
      }

      case "completed": {
        const depositWasCollected = depositCollected > 0 || depositHeld > 0;
        const showInvoice = canGenerateInvoice || invoiceCount > 0;
        const allSettled =
          (rentalAmount <= 0 || isRentalFullyPaid) &&
          depositStillToReturn <= 0 &&
          !canGenerateInvoice;
        return (
          <Card>
            <StatusCover
              status="completed"
              light="sky-ciel-lagon"
              icon={<CheckCircle className="h-4 w-4" />}
            />
            <CardContent className="space-y-xl pt-[calc(var(--space-xxl)*1.5)]">
              <div className="flex items-center gap-l">
                <div>
                  <p className="text-body-l font-heavy">{t("completedCard.title")}</p>
                  <p className="text-body-m text-muted-foreground">{t("completedCard.description")}</p>
                </div>
              </div>

              <ActionChecklist title={t("completedCard.toClose")}>
                {rentalAmount > 0 && rentalLine}
                {damageFees > 0 && (
                  <ActionChecklistItem
                    done
                    icon={TriangleAlert}
                    label={`${t("payment.damages")} · ${money(damageFees)}`}
                  />
                )}
                {depositWasCollected && (
                  <ActionChecklistItem
                    done={depositStillToReturn <= 0}
                    icon={Shield}
                    label={
                      depositStillToReturn > 0 ? t("payment.deposit") : t("payment.depositReturned")
                    }
                    detail={
                      depositStillToReturn > 0
                        ? t("paymentBadge.depositToReturnAmount", {
                            formattedAmount: money(depositStillToReturn),
                          })
                        : undefined
                    }
                    action={
                      <Button
                        size="sm"
                        variant="outline"
                        touch
                        disabled={readOnly}
                        onClick={() => onPaymentAction("depositReturn")}
                      >
                        {t("payment.returnDeposit")}
                      </Button>
                    }
                  />
                )}
                {showInvoice && (
                  <ActionChecklistItem
                    done={!canGenerateInvoice}
                    icon={FileText}
                    label={t("invoiceDocuments.types.invoice")}
                    action={
                      <Button
                        size="sm"
                        variant="outline"
                        touch
                        disabled={readOnly}
                        isPending={isGeneratingInvoice}
                        onClick={handleGenerateInvoice}
                      >
                        {t("invoiceDocuments.generate")}
                      </Button>
                    }
                  />
                )}
              </ActionChecklist>

              {allSettled && (
                <p className="flex items-center gap-m text-body-m font-medium text-success-ink">
                  <CheckCircle className="size-4 shrink-0" aria-hidden />
                  {t("completedCard.allSettled")}
                </p>
              )}
            </CardContent>
          </Card>
        );
      }

      case "cancelled":
        return (
          <Card>
            <StatusCover
              status="cancelled"
              light="sky-ciel-grenat"
              icon={<Ban className="h-4 w-4" />}
            />
            <CardContent className="space-y-xl pt-[calc(var(--space-xxl)*1.5)]">
              <div className="flex items-center gap-l">
                <div>
                  <p className="text-body-l font-heavy">{t("cancelledCard.title")}</p>
                  <p className="text-body-m text-muted-foreground">{t("cancelledCard.description")}</p>
                </div>
              </div>

              {/* Money still with the store after the cancellation, and the way back. */}
              {rentalPaid > 0 && (
                <div className={cn(
                  "flex flex-wrap items-center justify-between gap-m",
                  "corner-l p-l",
                  "text-body-m",
                  "bg-muted",
                )}>
                  <span>{t("cancelledCard.collected", { amount: money(rentalPaid) })}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    touch
                    disabled={readOnly}
                    onClick={() => onPaymentAction("refund")}
                  >
                    {t("payment.refundAction")}
                  </Button>
                </div>
              )}
              {depositHeld > 0 && (
                <div className={cn(
                  "flex flex-wrap items-center justify-between gap-m",
                  "corner-l p-l",
                  "text-body-m",
                  "bg-muted",
                )}>
                  <span>
                    {t("payment.depositCollected")} · {money(depositHeld)}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    touch
                    disabled={readOnly}
                    onClick={() => onPaymentAction("depositReturn")}
                  >
                    {t("payment.returnDeposit")}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        );

      case "rejected":
        return (
          <Card>
            <StatusCover
              status="rejected"
              light="sky-ciel-grenat"
              icon={<XCircle className="h-4 w-4" />}
            />
            <CardContent className="pt-[calc(var(--space-xxl)*1.5)]">
              <div className="flex items-center gap-l">
                <div>
                  <p className="text-body-l font-heavy">{t("rejectedCard.title")}</p>
                  <p className="text-body-m text-muted-foreground">{t("rejectedCard.description")}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        );

      case "quote":
        // The quote waits on the next step: a flat card, its status in the
        // tile (the quote's soft badge colour).
        return (
          <Card>
            <StatusCover
              status="quote"
              light="sky-ciel-violet"
              icon={<Clock className="h-4 w-4" />}
            />
            <CardContent className="space-y-xl pt-[calc(var(--space-xxl)*1.5)]">
              <div className="flex items-center gap-l">
                <div>
                  <p className="text-body-l font-heavy">{t("quoteCard.title")}</p>
                  <p className="mt-xxs text-body-m text-muted-foreground">
                    {t("quoteCard.description")}
                  </p>
                </div>
              </div>
              <div className="space-y-m">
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
                {cancelLink}
              </div>
            </CardContent>
          </Card>
        );

      case "declined":
        return (
          <Card>
            <StatusCover
              status="declined"
              light="sky-ciel-ardoise"
              icon={<XCircle className="h-4 w-4" />}
            />
            <CardContent className="pt-[calc(var(--space-xxl)*1.5)]">
              <div className="flex items-center gap-l">
                <div>
                  <p className="text-body-l font-heavy">{t("declinedCard.title")}</p>
                  <p className="text-body-m text-muted-foreground">{t("declinedCard.description")}</p>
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
        depositRemaining={pickup.deposit.done ? 0 : depositRemaining}
        pickupPointsLeft={pickupPointsLeft}
        hasOnlinePaymentPending={hasOnlinePaymentPending}
        currency={currency}
        disabled={readOnly || isLoading}
        onRecordPayment={(kind, amount) => onPaymentAction(kind, amount)}
        onShowPickupPoints={() =>
          document
            .getElementById(RESERVATION_ACTION_CARD_ID)
            ?.scrollIntoView({ behavior: "smooth", block: "start" })
        }
        onPartialReturn={onPartialReturn}
        onStatusAction={
          status === "confirmed"
            ? handlePickupIntent
            : status === "ongoing"
              ? handleReturnIntent
              : () => handleStatusChange("confirmed")
        }
      />

      <RejectRequestDialog
        open={rejectDialogOpen}
        onOpenChange={setRejectDialogOpen}
        onConfirm={handleReject}
        isPending={isLoading}
        readOnly={readOnly}
      />

      {/* Cancel Dialog */}
      {/* Stays open while the cancellation runs, so its spinner is seen and
          a refusal is read next to the question; it closes once done. */}
      <AlertDialog
        open={cancelDialogOpen}
        onOpenChange={(next) => (next || !isLoading) && setCancelDialogOpen(next)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogIcon tone="destructive">
              <XCircle />
            </AlertDialogIcon>
            <AlertDialogTitle>{t("cancelConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("cancelConfirmDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          {/* Cancelling keeps the money: say how much is in, before the click. */}
          {(rentalPaid > 0 || depositHeld > 0) && (
            <AlertDialogPanel>
              <div className="space-y-s corner-l bg-muted p-l text-body-m">
                <div className="flex items-center justify-between gap-l">
                  <span className="text-muted-foreground">{t("smartActions.alreadyCollected")}</span>
                  <span className="font-medium tabular-nums">{money(rentalPaid)}</span>
                </div>
                <div className="flex items-center justify-between gap-l">
                  <span className="text-muted-foreground">{t("payment.depositCollected")}</span>
                  <span className="font-medium tabular-nums">{money(depositHeld)}</span>
                </div>
              </div>
            </AlertDialogPanel>
          )}
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose
              render={<Button disabled={readOnly || isLoading} variant="ghost" size="lg" />}
            >
              {tCommon("back")}
            </AlertDialogClose>
            <Button
              disabled={readOnly}
              variant="destructive"
              size="xl"
              isPending={isLoading}
              onClick={handleCancel}
            >
              {t("cancelReservation")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PickupConfirmDialog
        open={pickupConfirmOpen}
        onOpenChange={setPickupConfirmOpen}
        checklist={pickup}
        rentalAmount={rentalAmount}
        rentalPaid={rentalPaid}
        currency={currency}
        customerNote={customerNote}
        acknowledged={acknowledgeWarnings}
        onAcknowledgedChange={setAcknowledgeWarnings}
        onSignInStore={() => openSignInStore(true)}
        onRecord={recordFromPickup}
        onConfirm={handlePickup}
        isPending={isLoading}
        readOnly={readOnly}
      />

      <ReturnConfirmDialog
        open={returnConfirmOpen}
        onOpenChange={setReturnConfirmOpen}
        rentalAmount={rentalAmount}
        rentalPaid={rentalPaid}
        depositAmount={depositAmount}
        depositCollected={depositCollected}
        depositReturned={depositReturned}
        hasActiveAuthorization={hasActiveAuthorization}
        currency={currency}
        onConfirm={handleReturn}
        onDeclareDamage={handleReturnWithDamage}
        isPending={isLoading}
        readOnly={readOnly}
      />

      {/* Inspection Prompt Dialog */}
      <Dialog open={!!inspectionPromptOpen} onOpenChange={() => setInspectionPromptOpen(null)}>
        <DialogPopup className="max-w-md">
          <DialogHeader sky="lagon" layout="hero" heroKey={<ClipboardCheck />}>
            <DialogTitle>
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
            <div className="p-xl corner-l bg-muted space-y-l">
              <div className="flex items-start gap-l">
                <div className="p-s corner-full bg-background shrink-0">
                  <ClipboardCheck className="h-4 w-4 text-foreground" />
                </div>
                <div>
                  <p className="text-body-m font-medium">
                    {inspectionPromptOpen === "departure"
                      ? tInspection("smartActions.departureInspectionBenefit")
                      : tInspection("smartActions.returnInspectionBenefit")}
                  </p>
                  <p className="text-body-s text-muted-foreground mt-xxs">
                    {tInspection("smartActions.inspectionDuration")}
                  </p>
                </div>
              </div>
            </div>
          </DialogPanel>

          <DialogFooter variant="stacked">
            {!inspectionRequired && (
              <Button
                disabled={readOnly}
                variant="ghost"
                size="lg"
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
              >
                {inspectionPromptOpen === "departure"
                  ? t("smartActions.skipInspectionPickup")
                  : t("smartActions.skipInspectionReturn")}
              </Button>
            )}
            <Button
              disabled={readOnly}
              size="xl"
              render={
                <Link
                  href={`/dashboard/reservations/${reservationId}/inspection/${inspectionPromptOpen}`}
                />
              }
            >
              <ClipboardCheck className="mr-m h-4 w-4" />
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

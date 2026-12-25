"use client";

import { useState } from "react";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { XCircle } from "lucide-react";
import { usePostHog } from "posthog-js/react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
  Button,
  Spinner,
  toastManager,
} from "@louez/ui";

import { DEFAULT_CONTRACT_SIGNATURE_MODE, type InspectionType } from "@louez/types";

import { ReservationGateDialog } from "@/components/dashboard/reservation-gate-dialog";
import { isPlaceholderCustomerEmail } from "@/components/dashboard/util.advisor-conversation";
import { useStore } from "@/contexts/store-context";
import { reservationsQueries } from "@/lib/queries/reservations.queries";
import { getDepositTotals, getRentalPaid } from "@/lib/reservations/util.payment-status";
import { getReservationRentalAmount, isReservationCatchUp } from "@louez/utils";
import { ReservationOverbookingDialog } from "@/components/dashboard/reservation-overbooking-dialog";
import { SigningLinkDialog } from "@/components/dashboard/signing-link-dialog";
import { isReservationGateRefusal } from "@/lib/billing/reservation-gate-error";
import { isContractSignatureRequiredRefusal } from "@/lib/reservations/contract-signature-refusal";
import { readInspectionRequiredRefusal } from "@/lib/reservations/inspection-required-refusal";
import {
  CONFIRMED_ANYWAY_EVENT,
  overridesAfter,
  readStatusStockRefusal,
  type StatusOverrides,
  type StatusStockOverrides,
  type StatusStockRefusal,
} from "@/lib/reservations/status-stock-refusal";
import { readUnitConflictRefusal } from "@/lib/reservations/unit-conflict-refusal";
import { apiErrorText, isLateFeeUnseen } from "@/lib/orpc/errors";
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
import type { LateFeeRequestInput } from "@louez/api/contracts/late-fees";
import type { StoreTargetStatus } from "@louez/api/contracts/reservations";

import { InspectionPromptDialog } from "./[id]/inspection-prompt-dialog";
import { PickupConfirmDialog } from "./[id]/pickup-confirm-dialog";
import { RejectRequestDialog } from "./[id]/reject-request-dialog";
import { ReturnConfirmDialog } from "./[id]/return-confirm-dialog";
import type { ReturnLateFeeSource } from "./[id]/use-return-late-fee";
import { getPickupChecklist, type PickupChecklist } from "./[id]/util.pickup-checklist";
import { reservationLinkActionHref } from "./[id]/util.reservation-link-action";
import type { Reservation, ReservationStatus, ReservationsPage } from "./reservations-types";

/**
 * What the pickup and return dialogs show, read from the reservation itself
 * (as its page reads it) when the list's button is pressed.
 */
interface ReservationMoneyState {
  reservation: Reservation;
  rentalAmount: number;
  rentalPaid: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  depositHeld: number;
  hasActiveAuthorization: boolean;
  checklist: PickupChecklist;
  /** The inspection the store requires before this step, not finished yet. */
  missingInspection: InspectionType | null;
  /** Ended long ago: what the store requires no longer blocks. */
  catchUp: boolean;
  /** Its late fees, as the return dialog reads them. */
  lateFee: ReturnLateFeeSource;
  /** Returned now, it costs something for its lateness. */
  lateFeeRuns: boolean;
}

/** The required inspection's prompt, and how to go on when it is skipped. */
interface InspectionPrompt {
  /** Closed, it keeps what it showed while it fades out. */
  open: boolean;
  reservationId: string;
  type: InspectionType;
  catchUp: boolean;
  onSkip: () => void;
}

/**
 * A return no late fee was shown for says so: should there be one all the same, it is
 * refused, and the return dialog shows the fee.
 */
const NO_LATE_FEE = { lateFee: { amount: "0" } } as const satisfies StatusOverrides;

/** What the closed pickup dialog renders while it fades out. */
const EMPTY_CHECKLIST = getPickupChecklist({
  rentalAmount: 0,
  rentalPaid: 0,
  depositAmount: 0,
  depositCollected: 0,
  hasActiveAuthorization: false,
  contractSigned: true,
  contractSignatureMode: DEFAULT_CONTRACT_SIGNATURE_MODE,
});

const readReservationMoneyState = async (
  queryClient: QueryClient,
  reservation: Reservation,
  currency: string,
): Promise<ReservationMoneyState> => {
  const [detail, contractSignatureMode] = await Promise.all([
    queryClient.fetchQuery({ ...reservationsQueries.detail(reservation.id), staleTime: 0 }),
    // The store's signature rule; a member who may not read the settings gets the default.
    queryClient
      .fetchQuery({
        ...orpc.dashboard.settings.get.queryOptions({ input: {} }),
        staleTime: 5 * 60_000,
      })
      .then((settings) => settings.reservationRules.contractSignatureMode)
      .catch(() => DEFAULT_CONTRACT_SIGNATURE_MODE),
  ]);
  const payments = detail.payments ?? [];
  const rentalAmount = getReservationRentalAmount(detail);
  const rentalPaid = getRentalPaid(payments, currency);
  const depositAmount = Number.parseFloat(detail.depositAmount || "0");
  const { collected, returned, held } = getDepositTotals(payments);
  const authorizationExpiresAt = detail.depositAuthorizationExpiresAt
    ? new Date(detail.depositAuthorizationExpiresAt)
    : null;
  const hasActiveAuthorization =
    detail.depositStatus === "authorized" &&
    (!authorizationExpiresAt || authorizationExpiresAt > new Date());

  const catchUp = isReservationCatchUp(new Date(detail.endDate), new Date());

  return {
    reservation,
    missingInspection: detail.missingInspection,
    catchUp,
    lateFee: {
      reservationId: reservation.id,
      endDate: new Date(detail.endDate),
      hasRule: detail.lateFee != null,
    },
    lateFeeRuns: detail.lateFee?.estimated != null,
    rentalAmount,
    rentalPaid,
    depositAmount,
    depositCollected: collected,
    depositReturned: returned,
    depositHeld: held,
    hasActiveAuthorization,
    checklist: getPickupChecklist({
      rentalAmount,
      rentalPaid,
      depositAmount,
      depositCollected: collected,
      hasActiveAuthorization,
      contractSigned: detail.contract.status === "signed",
      contractSignatureMode,
      catchUp,
    }),
  };
};

interface UseReservationActionsReturn {
  loadingAction: string | null;
  handleStatusChange: (
    e: React.MouseEvent,
    reservation: Reservation,
    newStatus: StoreTargetStatus,
  ) => Promise<void>;
  openRejectDialog: (e: React.MouseEvent, reservation: Reservation) => void;
  openCancelDialog: (e: React.MouseEvent, reservation: Reservation) => void;
  confirmDialogsProps: ConfirmDialogsProps;
}

interface ConfirmDialogsProps {
  rejectDialogOpen: boolean;
  setRejectDialogOpen: (open: boolean) => void;
  /** The request being refused, when its customer has an address: "See the e-mail" shows the refusal. */
  rejectEmailPreview: { reservationId: string; customerName: string } | null;
  cancelDialogOpen: boolean;
  setCancelDialogOpen: (open: boolean) => void;
  gateDialogOpen: boolean;
  setGateDialogOpen: (open: boolean) => void;
  handleReject: (reason: string | undefined) => Promise<void>;
  handleCancel: () => Promise<void>;
  loadingAction: string | null;
  /**
   * A confirmation the stock or the turnover buffer cannot cover: the
   * refusal, and the flags it was sent with, until the store chooses.
   */
  stockRefusal: {
    reservation: Reservation;
    refusal: StatusStockRefusal;
    sent: StatusStockOverrides;
  } | null;
  setStockRefusal: (stockRefusal: ConfirmDialogsProps["stockRefusal"]) => void;
  handleConfirmAnyway: () => Promise<void>;
  /** "Confirmer le retrait" / "Confirmer le retour", as on the reservation's page. */
  pickup: ReservationMoneyState | null;
  returning: ReservationMoneyState | null;
  /** One per reading of the late fee in the return dialog. */
  returnReading: number;
  closePickup: () => void;
  closeReturn: () => void;
  acknowledged: boolean;
  setAcknowledged: (acknowledged: boolean) => void;
  confirmPickup: () => Promise<void>;
  confirmReturn: (lateFee: LateFeeRequestInput | undefined) => Promise<void>;
  inspectionPrompt: InspectionPrompt | null;
  closeInspectionPrompt: () => void;
  signDialogOpen: boolean;
  openSignInStore: () => void;
  handleSignDialogChange: (open: boolean) => void;
  currency: string;
}

type ActionWarning = {
  key: string;
  params?: Record<string, string | number>;
};

export function useReservationActions(): UseReservationActionsReturn {
  const t = useTranslations("dashboard.reservations");
  const tErrors = useTranslations("errors");
  const queryClient = useQueryClient();
  const posthog = usePostHog();
  const { currency } = useStore();

  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [stockRefusal, setStockRefusal] = useState<ConfirmDialogsProps["stockRefusal"]>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [gateDialogOpen, setGateDialogOpen] = useState(false);
  const [selectedReservation, setSelectedReservation] = useState<Reservation | null>(null);
  const [pickup, setPickup] = useState<ReservationMoneyState | null>(null);
  const [returning, setReturning] = useState<ReservationMoneyState | null>(null);
  // One per reading of the late fee in the return dialog.
  const [returnReading, setReturnReading] = useState(0);
  const [acknowledged, setAcknowledged] = useState(false);
  const [inspectionPrompt, setInspectionPrompt] = useState<InspectionPrompt | null>(null);
  const [signDialogOpen, setSignDialogOpen] = useState(false);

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

  const updateStatusMutation = useMutation(
    orpc.dashboard.reservations.updateStatus.mutationOptions({
      onMutate: async (input) => {
        await queryClient.cancelQueries({
          queryKey: orpc.dashboard.reservations.list.key(),
        });

        const previous = queryClient.getQueriesData({
          queryKey: orpc.dashboard.reservations.list.key(),
        });

        queryClient.setQueriesData<ReservationsPage>(
          { queryKey: orpc.dashboard.reservations.list.key() },
          (current) =>
            current && {
              ...current,
              items: current.items.map((r) =>
                r.id === input.id ? { ...r, status: input.status } : r,
              ),
            },
        );

        return { previous };
      },
      onError: (_error, _input, ctx) => {
        if (ctx?.previous) {
          for (const [key, data] of ctx.previous) {
            queryClient.setQueryData(key, data);
          }
        }
      },
    }),
  );

  const cancelMutation = useMutation(
    orpc.dashboard.reservations.cancel.mutationOptions({
      onMutate: async (input) => {
        await queryClient.cancelQueries({
          queryKey: orpc.dashboard.reservations.list.key(),
        });

        const previous = queryClient.getQueriesData({
          queryKey: orpc.dashboard.reservations.list.key(),
        });

        queryClient.setQueriesData<ReservationsPage>(
          { queryKey: orpc.dashboard.reservations.list.key() },
          (current) =>
            current && {
              ...current,
              items: current.items.map((r) =>
                r.id === input.id ? { ...r, status: "cancelled" as const } : r,
              ),
            },
        );

        return { previous };
      },
      onError: (_error, _input, ctx) => {
        if (ctx?.previous) {
          for (const [key, data] of ctx.previous) {
            queryClient.setQueryData(key, data);
          }
        }
      },
    }),
  );

  const changeStatus = async (
    reservation: Reservation,
    newStatus: StoreTargetStatus,
    overrides: StatusOverrides = {},
  ): Promise<{ lateFeeUnseen: boolean }> => {
    let lateFeeUnseen = false;
    const analyticsAction = getReservationStatusAnalyticsAction(newStatus);
    if (analyticsAction) {
      captureReservationActionStarted({
        reservationId: reservation.id,
        reservationStatus: reservation.status,
        source: "reservations_list",
        action: analyticsAction,
        properties: { status_after: newStatus },
      });
    }

    setLoadingAction(`${reservation.id}-${newStatus}`);
    try {
      const result = await updateStatusMutation.mutateAsync({
        id: reservation.id,
        status: newStatus,
        ...overrides,
      });

      const warnings =
        result && typeof result === "object" && "warnings" in result
          ? (result as any).warnings
          : undefined;
      showWarnings(warnings, newStatus);

      toastManager.add({ title: t("statusUpdated"), type: "success" });
      await invalidateReservationAll(queryClient, reservation.id);
    } catch (error) {
      if (analyticsAction) {
        captureReservationActionFailed({
          reservationId: reservation.id,
          reservationStatus: reservation.status,
          source: "reservations_list",
          action: analyticsAction,
          properties: { error_code: "status_update_failed", status_after: newStatus },
        });
      }
      const refusal = readStatusStockRefusal(error);
      const missingInspection = readInspectionRequiredRefusal(error);
      if (isReservationGateRefusal(error)) setGateDialogOpen(true);
      else if (isContractSignatureRequiredRefusal(error))
        toastManager.add({ title: tErrors("contractSignatureRequired"), type: "error" });
      // Unknown when the button was pressed: asked now.
      else if (missingInspection)
        setInspectionPrompt({
          open: true,
          reservationId: reservation.id,
          type: missingInspection,
          catchUp: isReservationCatchUp(new Date(reservation.endDate), new Date()),
          onSkip: () =>
            void changeStatus(reservation, newStatus, {
              catchUp: true,
              lateFee: overrides.lateFee,
            }),
        });
      // The stock, or the turnover buffer, is short: the store may confirm
      // anyway, from the dialog.
      else if (refusal) setStockRefusal({ reservation, refusal, sent: overrides });
      else {
        lateFeeUnseen = isLateFeeUnseen(error);
        // Units the reservation holds cannot serve it: the store is told which.
        const unitConflict = readUnitConflictRefusal(error);
        toastManager.add({
          title: unitConflict
            ? tErrors("assignedUnitsConflict", { identifiers: unitConflict.identifiers })
            : apiErrorText(error, tErrors),
          type: "error",
        });
      }
    } finally {
      setLoadingAction(null);
    }
    // The return dialog shows the fee that began meanwhile, before anything is recorded.
    if (lateFeeUnseen) {
      const state = await readReservationMoneyState(queryClient, reservation, currency).catch(
        () => null,
      );
      if (state) {
        setReturnReading((reading) => reading + 1);
        setReturning(state);
      }
    }
    return { lateFeeUnseen };
  };

  // The pickup and the return ask first, as on the reservation's page, when
  // something is left to settle (the bug was a list that handed over without a
  // word) or the lateness costs something; with nothing left, the button acts at
  // once.
  const handleStatusChange = async (
    e: React.MouseEvent,
    reservation: Reservation,
    newStatus: StoreTargetStatus,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (newStatus !== "ongoing" && newStatus !== "completed") {
      await changeStatus(reservation, newStatus);
      return;
    }

    setLoadingAction(`${reservation.id}-${newStatus}`);
    let state: ReservationMoneyState | null = null;
    try {
      state = await readReservationMoneyState(queryClient, reservation, currency);
    } catch {
      // Unreadable: the status change answers for itself, as before.
    } finally {
      setLoadingAction(null);
    }

    if (!state) {
      await changeStatus(reservation, newStatus, newStatus === "completed" ? NO_LATE_FEE : {});
    } else if (state.missingInspection) {
      const read = state;
      setInspectionPrompt({
        open: true,
        reservationId: reservation.id,
        type: state.missingInspection,
        catchUp: state.catchUp,
        onSkip: () => void settleThenChange(read, newStatus),
      });
    } else {
      await settleThenChange(state, newStatus);
    }
  };

  /**
   * What is left to settle first, then the change. Past the inspection's
   * prompt, so a reservation that ended long ago goes past what it lacks.
   */
  const settleThenChange = async (
    state: ReservationMoneyState,
    newStatus: "ongoing" | "completed",
  ) => {
    if (newStatus === "ongoing" && state.checklist.hasWarnings) {
      setAcknowledged(false);
      setPickup(state);
    } else if (
      newStatus === "completed" &&
      (state.rentalPaid < state.rentalAmount || state.depositHeld > 0 || state.lateFeeRuns)
    ) {
      setReturning(state);
    } else {
      await changeStatus(state.reservation, newStatus, {
        catchUp: state.catchUp,
        ...(newStatus === "completed" && state.lateFee.hasRule ? NO_LATE_FEE : {}),
      });
    }
  };

  const confirmPickup = async () => {
    if (!pickup) return;
    await changeStatus(pickup.reservation, "ongoing", { catchUp: pickup.catchUp });
    setPickup(null);
  };

  const confirmReturn = async (lateFee: LateFeeRequestInput | undefined) => {
    if (!returning) return;
    const { lateFeeUnseen } = await changeStatus(returning.reservation, "completed", {
      catchUp: returning.catchUp,
      lateFee,
    });
    if (!lateFeeUnseen) setReturning(null);
  };

  // Signing from the pickup dialog comes back to it, read again.
  const openSignInStore = () => setSignDialogOpen(true);
  const handleSignDialogChange = (open: boolean) => {
    setSignDialogOpen(open);
    if (open || !pickup) return;
    void readReservationMoneyState(queryClient, pickup.reservation, currency)
      .then(setPickup)
      .catch(() => undefined);
  };

  const handleConfirmAnyway = async () => {
    if (!stockRefusal) return;
    const { reservation, refusal, sent } = stockRefusal;
    posthog.capture(CONFIRMED_ANYWAY_EVENT[refusal.kind], {
      ...reservationManagementAnalyticsBaseProperties,
      reservation_id: reservation.id,
      shortfall_count: refusal.shortfalls.length,
      source: "reservation_confirmation",
      entry_point: "reservations_list",
    });
    setStockRefusal(null);
    await changeStatus(reservation, "confirmed", overridesAfter(refusal, sent));
  };

  const handleReject = async (reason: string | undefined) => {
    if (!selectedReservation) return;

    captureReservationActionStarted({
      reservationId: selectedReservation.id,
      reservationStatus: selectedReservation.status,
      source: "reservations_list",
      action: reservationAnalyticsActions.rejectRequest,
      properties: { status_after: "rejected" },
    });

    setLoadingAction(`${selectedReservation.id}-reject`);
    try {
      const result = await updateStatusMutation.mutateAsync({
        id: selectedReservation.id,
        status: "rejected",
        rejectionReason: reason,
      });

      const warnings =
        result && typeof result === "object" && "warnings" in result
          ? (result as any).warnings
          : undefined;
      showWarnings(warnings, "rejected");

      toastManager.add({ title: t("reservationRejected"), type: "success" });
      await invalidateReservationAll(queryClient, selectedReservation.id);
    } catch {
      captureReservationActionFailed({
        reservationId: selectedReservation.id,
        reservationStatus: selectedReservation.status,
        source: "reservations_list",
        action: reservationAnalyticsActions.rejectRequest,
        properties: { error_code: "status_update_failed", status_after: "rejected" },
      });
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setLoadingAction(null);
      setRejectDialogOpen(false);
      setSelectedReservation(null);
    }
  };

  const handleCancel = async () => {
    if (!selectedReservation) return;

    captureReservationActionStarted({
      reservationId: selectedReservation.id,
      reservationStatus: selectedReservation.status,
      source: "reservations_list",
      action: reservationAnalyticsActions.cancelReservation,
    });

    setLoadingAction(`${selectedReservation.id}-cancel`);
    try {
      await cancelMutation.mutateAsync({ id: selectedReservation.id });
      toastManager.add({ title: t("reservationCancelled"), type: "success" });
      await invalidateReservationAll(queryClient, selectedReservation.id);
    } catch {
      captureReservationActionFailed({
        reservationId: selectedReservation.id,
        reservationStatus: selectedReservation.status,
        source: "reservations_list",
        action: reservationAnalyticsActions.cancelReservation,
        properties: { error_code: "cancel_failed" },
      });
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setLoadingAction(null);
      setCancelDialogOpen(false);
      setSelectedReservation(null);
    }
  };

  const openRejectDialog = (e: React.MouseEvent, reservation: Reservation) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedReservation(reservation);
    setRejectDialogOpen(true);
  };

  const openCancelDialog = (e: React.MouseEvent, reservation: Reservation) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedReservation(reservation);
    setCancelDialogOpen(true);
  };

  return {
    loadingAction,
    handleStatusChange,
    openRejectDialog,
    openCancelDialog,
    confirmDialogsProps: {
      rejectDialogOpen,
      setRejectDialogOpen,
      rejectEmailPreview:
        selectedReservation?.customer?.email &&
        !isPlaceholderCustomerEmail(selectedReservation.customer.email)
          ? {
              reservationId: selectedReservation.id,
              customerName:
                `${selectedReservation.customer.firstName} ${selectedReservation.customer.lastName}`.trim(),
            }
          : null,
      cancelDialogOpen,
      setCancelDialogOpen,
      gateDialogOpen,
      setGateDialogOpen,
      handleReject,
      handleCancel,
      loadingAction,
      stockRefusal,
      setStockRefusal,
      handleConfirmAnyway,
      pickup,
      returning,
      returnReading,
      closePickup: () => setPickup(null),
      closeReturn: () => setReturning(null),
      acknowledged,
      setAcknowledged,
      confirmPickup,
      confirmReturn,
      inspectionPrompt,
      closeInspectionPrompt: () =>
        setInspectionPrompt((prompt) => prompt && { ...prompt, open: false }),
      signDialogOpen,
      openSignInStore,
      handleSignDialogChange,
      currency,
    },
  };
}

export function ReservationConfirmDialogs({
  rejectDialogOpen,
  setRejectDialogOpen,
  rejectEmailPreview,
  cancelDialogOpen,
  setCancelDialogOpen,
  gateDialogOpen,
  setGateDialogOpen,
  handleReject,
  handleCancel,
  loadingAction,
  stockRefusal,
  setStockRefusal,
  handleConfirmAnyway,
  pickup,
  returning,
  returnReading,
  closePickup,
  closeReturn,
  acknowledged,
  setAcknowledged,
  confirmPickup,
  confirmReturn,
  inspectionPrompt,
  closeInspectionPrompt,
  signDialogOpen,
  openSignInStore,
  handleSignDialogChange,
  currency,
}: ConfirmDialogsProps) {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");

  return (
    <>
      {/* The same dialog as the reservation's page, with the reason for the e-mail. */}
      <RejectRequestDialog
        open={rejectDialogOpen}
        onOpenChange={setRejectDialogOpen}
        onConfirm={handleReject}
        isPending={loadingAction?.includes("reject") ?? false}
        emailPreview={rejectEmailPreview}
      />

      {inspectionPrompt && (
        <InspectionPromptDialog
          open={inspectionPrompt.open}
          onClose={closeInspectionPrompt}
          reservationId={inspectionPrompt.reservationId}
          type={inspectionPrompt.type}
          required
          catchUp={inspectionPrompt.catchUp}
          onSkip={() => {
            closeInspectionPrompt();
            inspectionPrompt.onSkip();
          }}
        />
      )}

      {/* The payment dialogs live on the reservation's page: "Enregistrer" leads
          there and opens them, amount prefilled. */}
      <PickupConfirmDialog
        open={pickup !== null && !signDialogOpen}
        onOpenChange={(open) => {
          if (!open) closePickup();
        }}
        checklist={pickup?.checklist ?? EMPTY_CHECKLIST}
        rentalAmount={pickup?.rentalAmount ?? 0}
        rentalPaid={pickup?.rentalPaid ?? 0}
        currency={currency}
        acknowledged={acknowledged}
        onAcknowledgedChange={setAcknowledged}
        onSignInStore={openSignInStore}
        recordHref={(kind) => reservationLinkActionHref(pickup?.reservation.id ?? "", kind)}
        onConfirm={() => void confirmPickup()}
        isPending={loadingAction?.endsWith("-ongoing") ?? false}
      />

      {pickup && (
        <SigningLinkDialog
          open={signDialogOpen}
          onOpenChange={handleSignDialogChange}
          reservationId={pickup.reservation.id}
          documentType="contract"
        />
      )}

      <ReturnConfirmDialog
        open={returning !== null}
        reading={returnReading}
        onOpenChange={(open) => {
          if (!open) closeReturn();
        }}
        lateFee={returning?.lateFee ?? null}
        rentalAmount={returning?.rentalAmount ?? 0}
        rentalPaid={returning?.rentalPaid ?? 0}
        depositAmount={returning?.depositAmount ?? 0}
        depositCollected={returning?.depositCollected ?? 0}
        depositReturned={returning?.depositReturned ?? 0}
        hasActiveAuthorization={returning?.hasActiveAuthorization ?? false}
        currency={currency}
        onConfirm={(lateFee) => void confirmReturn(lateFee)}
        damageHref={
          returning ? reservationLinkActionHref(returning.reservation.id, "damage") : undefined
        }
        isPending={loadingAction?.endsWith("-completed") ?? false}
      />

      {/* Cancel Dialog */}
      <AlertDialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogIcon tone="destructive">
              <XCircle />
            </AlertDialogIcon>
            <AlertDialogTitle>{t("cancelConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("cancelConfirmDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
              {tCommon("back")}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button variant="destructive" size="xl" />}
              onClick={handleCancel}
            >
              {loadingAction?.includes("cancel") ? <Spinner className="mr-m h-4 w-4" /> : null}
              {t("cancelReservation")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ReservationGateDialog open={gateDialogOpen} onOpenChange={setGateDialogOpen} />

      <ReservationOverbookingDialog
        open={stockRefusal !== null}
        onOpenChange={(open) => {
          if (!open) setStockRefusal(null);
        }}
        shortfalls={stockRefusal?.refusal.shortfalls ?? []}
        intent={stockRefusal?.refusal.kind === "buffer" ? "confirmPastBuffer" : "confirm"}
        isPending={loadingAction?.endsWith("-confirmed") ?? false}
        onConfirm={handleConfirmAnyway}
      />
    </>
  );
}

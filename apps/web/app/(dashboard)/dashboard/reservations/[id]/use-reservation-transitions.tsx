"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { usePostHog } from "posthog-js/react";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";

import type { LateFeeRequestInput } from "@louez/api/contracts/late-fees";
import type { StoreTargetStatus } from "@louez/api/contracts/reservations";
import type { ContractSignatureMode } from "@louez/types";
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
  toastManager,
} from "@louez/ui";

import { ReservationGateDialog } from "@/components/dashboard/reservation-gate-dialog";
import { ReservationOverbookingDialog } from "@/components/dashboard/reservation-overbooking-dialog";
import { SigningLinkDialog } from "@/components/dashboard/signing-link-dialog";
import { isReservationGateRefusal } from "@/lib/billing/reservation-gate-error";
import { apiErrorKey, apiErrorText, isLateFeeUnseen } from "@/lib/orpc/errors";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import { reservationsMutations, reservationsQueries } from "@/lib/queries/reservations.queries";
import {
  reservationAnalyticsActions,
  reservationManagementAnalyticsBaseProperties,
} from "@/lib/product-analytics/analytics-events";
import { getReservationStatusAnalyticsAction } from "@/lib/product-analytics/reservation-analytics";
import {
  captureReservationActionFailed,
  captureReservationActionStarted,
} from "@/lib/product-analytics/reservation-analytics-client";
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

import { InspectionPromptDialog } from "./inspection-prompt-dialog";
import { PickupConfirmDialog } from "./pickup-confirm-dialog";
import { RejectRequestDialog } from "./reject-request-dialog";
import { ReturnConfirmDialog } from "./return-confirm-dialog";
import { useReservationMoney } from "./use-reservation-money";
import type { PaymentActionKind, PaymentActionOutcome } from "./util.payment-action";
import { getPickupChecklist } from "./util.pickup-checklist";
import {
  readReservationLinkAction,
  withoutReservationLinkAction,
} from "./util.reservation-link-action";

type ActionWarning = {
  key: string;
  params?: Record<string, string | number>;
};

/** A confirmed reservation's "Prepared" flag, as the page reads it. */
export interface ReservationPreparation {
  preparedAt: Date | null;
  preparedByName: string | null;
  /** What the preparation covers, as read: a change since refuses the mark. */
  token: string;
}

export interface ReservationTransitionsInput {
  readOnly: boolean;
  reservationId: string;
  status: string;
  customerName: string;
  /** The customer has a real address: the refusal's e-mail can be previewed. */
  customerHasEmail?: boolean;
  /** The customer's own note, shown again at the pickup. */
  customerNote?: string | null;
  rentalAmount: number;
  rentalPaid: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  /** The deposit held: collected, less what was given back. */
  depositHeld: number;
  hasActiveAuthorization: boolean;
  currency: string;
  /** Inspections are on and the reservation has lines that can be inspected. */
  inspectionEnabled: boolean;
  inspectionMode: "optional" | "recommended" | "required";
  hasDepartureInspection: boolean;
  hasReturnInspection: boolean;
  contractSigned: boolean;
  contractSignatureMode: ContractSignatureMode;
  /** Ended long ago (`isReservationCatchUp`): what the store requires no longer blocks. */
  catchUp: boolean;
  /** When everything is due back, and whether a late return costs something. */
  endDate: Date;
  hasLateFeeRule: boolean;
  /** Null while the store does not mark reservations prepared. */
  preparation: ReservationPreparation | null;
  /** Opens one of the payments card's own dialogs, and calls back with how it closed. */
  onPaymentAction: (
    kind: PaymentActionKind,
    amount?: number,
    onClosed?: (outcome: PaymentActionOutcome) => void,
  ) => void;
  /** A return charged a late fee: the payments open on it, with every way to be paid. */
  onLateFeeOwed: () => void;
}

/**
 * Every status change of the reservation page, with the dialogs they open:
 * accept (and its refusals: billing gate, contract, inspection, stock, units),
 * reject, cancel, pickup (inspection prompt, then the warnings), return (and
 * with damage), the contract signed in store or sent for signature, the preparation
 * mark, the invoice. The counter, the Actions menu, the phone bar and the
 * shortcuts call the same handlers; `dialogs` mounts once on the page.
 */
export const useReservationTransitions = (input: ReservationTransitionsInput) => {
  const {
    readOnly,
    reservationId,
    status,
    customerName,
    customerHasEmail = false,
    customerNote,
    rentalAmount,
    rentalPaid,
    depositAmount,
    depositCollected,
    depositReturned,
    depositHeld,
    hasActiveAuthorization,
    currency,
    inspectionEnabled,
    inspectionMode,
    hasDepartureInspection,
    hasReturnInspection,
    contractSigned,
    contractSignatureMode,
    catchUp,
    endDate,
    hasLateFeeRule,
    preparation,
    onPaymentAction,
    onLateFeeOwed,
  } = input;
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const money = useReservationMoney(currency);
  const queryClient = useQueryClient();
  const posthog = usePostHog();
  const router = useRouter();

  const [isLoading, setIsLoading] = useState(false);
  // A status change on its way: a second press (⌘↵ twice, a double tap) sends nothing.
  const changing = useRef(false);
  // The last change was refused for a late fee no one had seen: the return dialog shows it.
  const lateFeeUnseen = useRef(false);
  // A confirmation the stock or the turnover buffer refused anyway (it changed
  // since the read-ahead): the refusal, and the flags it was sent with.
  const [stockRefusal, setStockRefusal] = useState<{
    refusal: StatusStockRefusal;
    sent: StatusStockOverrides;
  } | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [gateDialogOpen, setGateDialogOpen] = useState(false);
  const [pickupConfirmOpen, setPickupConfirmOpen] = useState(false);
  const [returnConfirmOpen, setReturnConfirmOpen] = useState(false);
  // One per reading of the late fee in the return dialog.
  const [returnReading, setReturnReading] = useState(0);
  const [inspectionPromptOpen, setInspectionPromptOpen] = useState<"departure" | "return" | null>(
    null,
  );
  // The required inspection was skipped in its prompt: the change says so.
  const [inspectionSkipped, setInspectionSkipped] = useState(false);
  const [acknowledgeWarnings, setAcknowledgeWarnings] = useState(false);
  const generateInvoiceMutation = useMutation(reservationsMutations.generateInvoice());
  const [isInvoiceRefreshing, startInvoiceRefresh] = useTransition();
  const isGeneratingInvoice = generateInvoiceMutation.isPending || isInvoiceRefreshing;
  // Signing from the pickup warning goes back to the pickup confirmation when done.
  const [signDialog, setSignDialog] = useState<{ open: boolean; fromPickup: boolean }>({
    open: false,
    fromPickup: false,
  });

  const formatWarning = (warning: ActionWarning) =>
    tErrors(warning.key.replace("errors.", ""), warning.params || {});

  const showWarnings = (warnings: unknown, newStatus: StoreTargetStatus) => {
    if (!Array.isArray(warnings) || warnings.length === 0) return;
    const parsed: ActionWarning[] = warnings
      .filter(
        (warning): warning is ActionWarning =>
          Boolean(warning) &&
          typeof warning === "object" &&
          "key" in warning &&
          typeof (warning as { key?: unknown }).key === "string",
      )
      .map((warning) => ({ key: warning.key, params: warning.params }));
    if (parsed.length === 0) return;
    // An accepted request's insurance warnings stand apart from the others.
    const groups =
      newStatus === "confirmed"
        ? [
            parsed.filter((warning) => warning.key.startsWith("errors.tulip")),
            parsed.filter((warning) => !warning.key.startsWith("errors.tulip")),
          ]
        : [parsed];
    for (const group of groups) {
      if (group.length === 0) continue;
      toastManager.add({ title: group.map(formatWarning).join(" • "), type: "warning" });
    }
  };

  const shouldPromptDepartureInspection =
    inspectionEnabled && !hasDepartureInspection && inspectionMode !== "optional";
  const shouldPromptReturnInspection =
    inspectionEnabled && !hasReturnInspection && inspectionMode !== "optional";
  const inspectionRequired = inspectionMode === "required";

  // What the pickup still lacks: the dialog and the list read the same list.
  const pickup = getPickupChecklist({
    rentalAmount,
    rentalPaid,
    depositAmount,
    depositCollected,
    hasActiveAuthorization,
    contractSigned,
    contractSignatureMode,
    notPrepared: preparation !== null && preparation.preparedAt === null,
    catchUp,
  });
  const hasWarnings = status === "confirmed" && pickup.hasWarnings;

  const detailKey = orpc.dashboard.reservations.get.key({ input: { id: reservationId } });
  const optimisticStatus = async (next: string) => {
    await queryClient.cancelQueries({ queryKey: detailKey });
    const previous = queryClient.getQueryData(detailKey);
    queryClient.setQueryData(detailKey, (current: any) =>
      current ? { ...current, status: next } : current,
    );
    return { previous };
  };
  const rollback = (ctx: { previous: unknown } | undefined) => {
    if (ctx?.previous) queryClient.setQueryData(detailKey, ctx.previous);
  };

  const updateStatusMutation = useMutation(
    orpc.dashboard.reservations.updateStatus.mutationOptions({
      onMutate: (variables) => optimisticStatus(variables.status),
      onError: (_error, _variables, ctx) => rollback(ctx),
    }),
  );
  const cancelMutation = useMutation(
    orpc.dashboard.reservations.cancel.mutationOptions({
      onMutate: () => optimisticStatus("cancelled"),
      onError: (_error, _variables, ctx) => rollback(ctx),
    }),
  );
  const sendSignatureLinkMutation = useMutation(
    orpc.dashboard.reservations.sendReservationEmail.mutationOptions({
      onSuccess: () => invalidateReservationAll(queryClient, reservationId),
    }),
  );
  const setPreparedMutation = useMutation(
    orpc.dashboard.reservations.setPrepared.mutationOptions(),
  );

  const changeStatus = async (
    newStatus: StoreTargetStatus,
    reason?: string,
    overrides: StatusOverrides = {},
  ) => {
    if (changing.current) return false;
    changing.current = true;
    lateFeeUnseen.current = false;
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
          ? (result as { warnings?: unknown }).warnings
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
      // The stock changed since the read-ahead: the store may still confirm anyway.
      else if (refusal) setStockRefusal({ refusal, sent: overrides });
      else {
        // Units the reservation holds cannot serve it: the store is told which.
        const unitConflict = readUnitConflictRefusal(error);
        toastManager.add({
          title: unitConflict
            ? tErrors("assignedUnitsConflict", { identifiers: unitConflict.identifiers })
            : apiErrorText(error, tErrors),
          type: "error",
        });
      }
      if (isLateFeeUnseen(error)) {
        lateFeeUnseen.current = true;
        setReturnReading((reading) => reading + 1);
        setReturnConfirmOpen(true);
      }
      return false;
    } finally {
      changing.current = false;
      setIsLoading(false);
      setAcknowledgeWarnings(false);
    }
  };

  const captureConfirmedAnyway = (kind: StatusStockRefusal["kind"], shortfallCount: number) => {
    posthog.capture(CONFIRMED_ANYWAY_EVENT[kind], {
      ...reservationManagementAnalyticsBaseProperties,
      reservation_id: reservationId,
      shortfall_count: shortfallCount,
      source: "reservation_confirmation",
      entry_point: "reservation_detail",
    });
  };

  /** Accept a request, or confirm a quote. */
  const accept = () => changeStatus("confirmed");

  /**
   * "Accept anyway": the overbooking dialog asks on the lines the stock read
   * again names; booking over the stock is confirmed there (prod).
   */
  const reviewStockShortfalls = (refusal: StatusStockRefusal) =>
    setStockRefusal({ refusal, sent: {} });

  const handleConfirmAnyway = async () => {
    if (!stockRefusal) return;
    const { refusal, sent } = stockRefusal;
    captureConfirmedAnyway(refusal.kind, refusal.shortfalls.length);
    setStockRefusal(null);
    await changeStatus("confirmed", undefined, overridesAfter(refusal, sent));
  };

  const handleReject = async (reason: string | undefined) => {
    await changeStatus("rejected", reason);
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

  // What the store went past in the dialogs, on a reservation that ended long
  // ago: the inspection skipped, or the unsigned contract acknowledged.
  const handlePickup = async (skipped = inspectionSkipped) => {
    const unsigned = contractSignatureMode === "required" && !contractSigned;
    await changeStatus("ongoing", undefined, { catchUp: catchUp && (skipped || unsigned) });
    setPickupConfirmOpen(false);
  };

  /**
   * What is left once it is back: the late fees it was charged, which the deposit
   * may pay, else the deposit held to give back.
   */
  const settleAfterReturn = (fee: LateFeeRequestInput | undefined) => {
    if (fee && "amount" in fee && Number(fee.amount) > 0) onLateFeeOwed();
    else if (depositHeld > 0) onPaymentAction("depositReturn");
  };

  // Back in good condition, or after damages: what is left to settle comes next.
  const handleReturn = async (fee: LateFeeRequestInput | undefined) => {
    const returned = await changeStatus("completed", undefined, {
      catchUp: catchUp && inspectionSkipped,
      lateFee: fee,
    });
    if (!lateFeeUnseen.current) setReturnConfirmOpen(false);
    if (returned) settleAfterReturn(fee);
  };

  /** "Mark picked up": the inspection first when the store asks for it, then the warnings. */
  const pickupIntent = () => {
    setInspectionSkipped(false);
    if (shouldPromptDepartureInspection) setInspectionPromptOpen("departure");
    else if (hasWarnings) setPickupConfirmOpen(true);
    else void handlePickup();
  };

  // A payment recorded from the pickup dialog comes back to it, its block ticked.
  const recordFromPickup = (kind: "rental" | "deposit", amount: number) => {
    setPickupConfirmOpen(false);
    onPaymentAction(kind, amount, () => setPickupConfirmOpen(true));
  };

  // "Return with damage": the damage first (the server takes it on a rental
  // still out), then the return, then its late fees or the deposit back with the
  // damage taken off. Closing the damage dialog unsaved goes back to the return.
  const declareDamageThenReturn = (fee: LateFeeRequestInput | undefined) => {
    setReturnConfirmOpen(false);
    onPaymentAction("damage", undefined, (outcome) => {
      if (!outcome.done) {
        setReturnConfirmOpen(true);
        return;
      }
      void changeStatus("completed", undefined, {
        catchUp: catchUp && inspectionSkipped,
        lateFee: fee,
      }).then((returned) => {
        if (returned) settleAfterReturn(fee);
      });
    });
  };

  /**
   * "Return with damage" without the return dialog. A late return goes through
   * it first: what the lateness costs is seen there before anything is recorded.
   * Read now: the page may have been opened before the return was late.
   */
  const returnWithDamage = async () => {
    if (!hasLateFeeRule) {
      declareDamageThenReturn(undefined);
      return;
    }
    const preview = await queryClient
      .fetchQuery(reservationsQueries.returnLateFee({ id: reservationId }))
      .catch(() => null);
    // Unread, the return dialog reads it again and says so.
    if (!preview || preview.late) setReturnConfirmOpen(true);
    else declareDamageThenReturn({ amount: "0" });
  };

  /** "Confirm return": the inspection first when the store asks for it. */
  const returnIntent = () => {
    setInspectionSkipped(false);
    if (shouldPromptReturnInspection) setInspectionPromptOpen("return");
    else setReturnConfirmOpen(true);
  };

  /** On from the prompt without the inspection: the same steps, minus that one. */
  const skipInspection = () => {
    setInspectionSkipped(true);
    setInspectionPromptOpen(null);
    if (inspectionPromptOpen === "return") setReturnConfirmOpen(true);
    else if (hasWarnings) setPickupConfirmOpen(true);
    else void handlePickup(true);
  };

  const openSignInStore = (fromPickup = false) => {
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

  /** Marks the reservation prepared, or takes the mark back. */
  const togglePrepared = async () => {
    if (!preparation) return;
    const prepared = preparation.preparedAt !== null;
    try {
      await setPreparedMutation.mutateAsync({
        id: reservationId,
        prepared: !prepared,
        preparationToken: preparation.token,
      });
      toastManager.add({
        title: prepared ? t("preparation.unmarked") : t("preparation.marked"),
        type: "success",
      });
    } catch (error) {
      const key = apiErrorKey(error);
      toastManager.add({
        title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
        type: "error",
      });
    } finally {
      // Marked, or refused because the reservation changed: the page reads it again.
      await invalidateReservationAll(queryClient, reservationId);
    }
  };

  const generateInvoice = () =>
    generateInvoiceMutation.mutate(
      { reservationId },
      {
        onSuccess: () => {
          toastManager.add({ title: t("invoiceDocuments.generationSuccess"), type: "success" });
          startInvoiceRefresh(() => router.refresh());
        },
        onError: () =>
          toastManager.add({ title: t("invoiceDocuments.generationError"), type: "error" }),
      },
    );

  // A link from the list ("Record €142.05", "Declare damage") lands here with
  // what to open; once run, it leaves the address.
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
      if (status === "ongoing") void returnWithDamage();
      else onPaymentAction("damage");
    } else {
      onPaymentAction(
        action,
        action === "rental" ? pickup.rental.remaining : pickup.deposit.remaining,
      );
    }
    // Runs once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dialogs: ReactNode = (
    <>
      <RejectRequestDialog
        open={rejectDialogOpen}
        onOpenChange={setRejectDialogOpen}
        onConfirm={handleReject}
        isPending={isLoading}
        readOnly={readOnly}
        emailPreview={customerHasEmail ? { reservationId, customerName } : null}
      />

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
                  <span className="text-muted-foreground">
                    {t("smartActions.alreadyCollected")}
                  </span>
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
        onConfirm={() => void handlePickup()}
        isPending={isLoading}
        readOnly={readOnly}
      />

      <ReturnConfirmDialog
        open={returnConfirmOpen}
        reading={returnReading}
        onOpenChange={setReturnConfirmOpen}
        lateFee={{ reservationId, endDate, hasRule: hasLateFeeRule }}
        rentalAmount={rentalAmount}
        rentalPaid={rentalPaid}
        depositAmount={depositAmount}
        depositCollected={depositCollected}
        depositReturned={depositReturned}
        hasActiveAuthorization={hasActiveAuthorization}
        currency={currency}
        onConfirm={handleReturn}
        onDeclareDamage={declareDamageThenReturn}
        isPending={isLoading}
        readOnly={readOnly}
      />

      <InspectionPromptDialog
        open={inspectionPromptOpen !== null}
        onClose={() => setInspectionPromptOpen(null)}
        reservationId={reservationId}
        type={inspectionPromptOpen ?? (status === "ongoing" ? "return" : "departure")}
        required={inspectionRequired}
        catchUp={catchUp}
        onSkip={skipInspection}
        readOnly={readOnly}
      />

      <SigningLinkDialog
        open={signDialog.open}
        onOpenChange={handleSignDialogChange}
        reservationId={reservationId}
        documentType="contract"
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

  return {
    pickup,
    isLoading,
    isGeneratingInvoice,
    isPreparing: setPreparedMutation.isPending,
    isSendingSignature: sendSignatureLinkMutation.isPending,
    accept,
    reviewStockShortfalls,
    openReject: () => setRejectDialogOpen(true),
    openCancel: () => setCancelDialogOpen(true),
    pickupIntent,
    returnIntent,
    returnWithDamage,
    openSignInStore: () => openSignInStore(false),
    sendSignatureLink,
    togglePrepared,
    generateInvoice,
    dialogs,
  };
};

export type ReservationTransitions = ReturnType<typeof useReservationTransitions>;

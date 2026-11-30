"use client";

import { useRouter } from "next/navigation";
import { SuccessSolidIcon } from "@louez/ui/icons";
import { useState, useEffect, useEffectEvent, useRef } from "react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CreditCard,
  Plus,
  Check,
  AlertCircle,
  ArrowDownLeft,
  Trash2,
  Loader2,
  Banknote,
  Building2,
  Wallet,
  Receipt,
  ChevronDown,
  ShieldCheck,
  Clock,
  Wifi,
  Send,
  MoreHorizontal,
} from "lucide-react";
import { toastManager } from "@louez/ui";
import {
  getRentalRemaining,
  getReservationRentalAmount,
} from "@/lib/reservations/util.rental-amount";
import { formatDistanceToNow } from "date-fns";

import { Button } from "@louez/ui";
import { Badge } from "@louez/ui";
import { Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogTitle,
} from "@louez/ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@louez/ui";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
} from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { Input } from "@louez/ui";
import { ToggleGroup, ToggleGroupItem } from "@louez/ui";
import { Label } from "@louez/ui";
import { Textarea } from "@louez/ui";
import { Progress, ProgressIndicator, ProgressTrack } from "@louez/ui";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import {
  cn,
  currencyMinorDigits,
  depositHoldRowKind,
  getCurrencySymbol,
  normalizeCurrency,
} from "@louez/utils";
import {
  currencyMinorOf,
  depositBalance,
  depositReturnAmount,
  recordedPaymentAmount,
} from "@louez/api/services/payment-amount";

import { formatStoreDate } from "@/lib/utils/store-date";
import { useStoreTimezone } from "@/contexts/store-context";
import { ReferralNudge } from "@/components/dashboard/referral-nudge";
import { orpc } from "@/lib/orpc/react";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { paymentRefusalKey } from "@/lib/reservations/util.payment-refusal";
import { typedAmount } from "@/lib/reservations/util.typed-amount";
import {
  getDamageFees,
  getDepositStillToReturn,
  getDepositTotals,
  getRentalPaid,
  isClosedWithoutRental,
  isMoneyCollectedInStatus,
  readPaymentRow,
  refundedPaymentState,
  refundStatusByRow,
} from "@/lib/reservations/util.payment-status";
import { reservationAnalyticsActions } from "@/lib/product-analytics/analytics-events";
import {
  captureReservationActionFailed,
  captureReservationActionStarted,
} from "@/lib/product-analytics/reservation-analytics-client";
import type { StripeDashboardKind } from "@louez/api/adapters/stripe-connect";

import { DepositAttemptDialog } from "./deposit-attempt-dialog";
import { ManualPaymentRefundDialog } from "./manual-payment-refund-dialog";
import { PaymentStatusBadge } from "./payment-status-badge";
import { PendingStripeRefundsWatcher } from "./pending-stripe-refunds-watcher";
import { StripePaymentRowActions } from "./stripe-payment-row-actions";
import { StripeRefundDialog } from "./stripe-refund-dialog";
import { RequestPaymentModal } from "./request-payment-modal";
import { useReservationMoney } from "./use-reservation-money";
import type {
  PaymentActionKind,
  PaymentActionOutcome,
  PaymentActionRequest,
} from "./util.payment-action";
import { formatAmountInput, parseAmountInput } from "./util.payment-amount-input";
import {
  getRemainingRefundableAmount,
  isManualPaymentMethod,
  isManualPaymentRefundEligible,
} from "./util.payment-refunds";
import { onlineRentalTile, paymentHistoryRows } from "./util.payment-history";
import {
  type ReservationPayment,
  type StripePaymentDispute,
  type StripeRefundOperation,
  cardBrandLabel,
  opensInStripe,
  paymentTypeKey,
  stripeRefundAvailability,
  stripeRefundFailureOf,
} from "./util.stripe-refund";
import { useFormatLocale } from "@/hooks/use-format-locale";

/** A payment row, as `reservations.get` gives it. */
type Payment = ReservationPayment;

/** The errors of a deposit hold request that tell the store what to do next. */
const HOLD_REQUEST_ERRORS = new Set([
  "errors.stripe.authorizationInProgress",
  "errors.stripe.authorizationUnconfirmed",
  "errors.stripe.authorizationFailed",
  "errors.stripe.invalidDepositStatus",
  "errors.stripe.noSavedCard",
  "errors.stripe.noDepositRequired",
  "errors.depositAttempt.needsStripe",
]);

interface PaymentMethodInfo {
  id: string;
  brand: string | null;
  last4: string | null;
  expMonth: number | null;
  expYear: number | null;
}

type PaymentType = "rental" | "deposit" | "deposit_return" | "damage" | "adjustment";
export type PaymentMethod = "cash" | "card" | "transfer" | "check" | "other";

type DepositStatus =
  | "none"
  | "pending"
  | "card_saved"
  | "authorized"
  | "captured"
  | "released"
  | "failed";

interface UnifiedPaymentSectionProps {
  readOnly?: boolean;
  reservationId: string;
  reservationNumber: string;
  depositAmount: string;
  totalAmount: string;
  payments: Payment[];
  /** The refunds asked through Louez (`reservation.refunds`): whether Stripe settled each. */
  refunds: readonly StripeRefundOperation[];
  /** The disputes on its online payments (`reservation.disputes`): an open one stops a refund. */
  disputes: readonly StripePaymentDispute[];
  /** What the member may do with a payment taken online, and the store's Stripe dashboard. */
  stripeAccess: {
    /** Refund it: the right a refund given by hand needs (`write`). */
    canRefund: boolean;
    /** Open the store's Stripe dashboard (`manage_settings`). */
    canOpenStripe: boolean;
    dashboardKind: StripeDashboardKind | null;
  };
  status: string;
  currency?: string;
  // Deposit authorization props
  depositStatus: DepositStatus | null;
  depositAuthorizationExpiresAt: Date | null;
  stripePaymentMethodId: string | null;
  // Request payment props
  customer: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string | null;
  };
  stripeConfigured: boolean;
  defaultPaymentMethod?: PaymentMethod;
  /** "Enregistrer un paiement", opened by the page; the section keeps its own state without them. */
  paymentModalOpen?: boolean;
  onPaymentModalOpenChange?: (open: boolean) => void;
  /** A money dialog the page asks for (util.payment-action.ts); each new `key` opens it. */
  paymentAction?: PaymentActionRequest | null;
  /** How the requested dialog closed. */
  onPaymentActionClosed?: (outcome: PaymentActionOutcome) => void;
}

const METHOD_ICONS: Record<string, React.ReactNode> = {
  cash: <Banknote className="h-3.5 w-3.5" />,
  card: <CreditCard className="h-3.5 w-3.5" />,
  transfer: <Building2 className="h-3.5 w-3.5" />,
  check: <Receipt className="h-3.5 w-3.5" />,
  stripe: <CreditCard className="h-3.5 w-3.5 text-[#635BFF]" />,
  other: <Wallet className="h-3.5 w-3.5" />,
};


/** A payment Stripe counts as refunded in full, by what Louez knows of its refunds. */
const REFUNDED_PAYMENT_LABEL = {
  done: "payment.statusRefunded",
  issued: "payment.refundIssued",
} as const;

/**
 * The online tile by what it tells: money received (+), a refund made (-, the sign the
 * history gives a refund), one issued at Stripe whose settlement Louez does not know, one
 * Stripe is still processing, or one it failed (struck). Tinted, without a border, as
 * every block inside the card.
 */
const ONLINE_TILE = {
  received: {
    label: "onlinePayment.received",
    sign: "+",
    box: "bg-emerald-50 dark:bg-emerald-950/30",
    amount: "text-emerald-700 dark:text-emerald-400",
  },
  done: {
    label: "payment.refundBadge",
    sign: "-",
    box: "bg-emerald-50 dark:bg-emerald-950/30",
    amount: "text-emerald-700 dark:text-emerald-400",
  },
  issued: {
    label: "payment.refundIssued",
    sign: "-",
    box: "bg-blue-50 dark:bg-blue-950/30",
    amount: "text-blue-700 dark:text-blue-400",
  },
  processing: {
    label: "payment.refundProcessing",
    sign: "-",
    box: "bg-blue-50 dark:bg-blue-950/30",
    amount: "text-blue-700 dark:text-blue-400",
  },
  failed: {
    label: "payment.refundBadge",
    sign: "",
    box: "bg-muted/50",
    amount: "text-muted-foreground line-through",
  },
} as const;

export function UnifiedPaymentSection({
  reservationId,
  reservationNumber,
  depositAmount,
  totalAmount,
  payments,
  refunds,
  disputes,
  stripeAccess,
  status,
  currency = "EUR",
  depositStatus: depositStatusProp,
  depositAuthorizationExpiresAt,
  stripePaymentMethodId,
  customer,
  stripeConfigured,
  defaultPaymentMethod = "cash",
  paymentModalOpen: paymentModalOpenProp,
  onPaymentModalOpenChange,
  paymentAction,
  onPaymentActionClosed,
  readOnly = false,
}: UnifiedPaymentSectionProps) {
  const t = useTranslations("dashboard.reservations");
  const { intl: formatLocale, dateFns: dateLocale } = useFormatLocale();
  const tCommon = useTranslations("common");
  const tCustomers = useTranslations("dashboard.customers");
  const tErrors = useTranslations("errors");
  const timezone = useStoreTimezone();
  const currencySymbol = getCurrencySymbol(currency);
  // Every amount the section and its dialogs show, as the items card writes them.
  const money = useReservationMoney(currency);
  // The amount inputs are text in the user's format ("142,05"), with the
  // currency's decimals: whole units in yen.
  const amountDecimals = currencyMinorDigits(currency) ?? 2;
  const amountInput = (amount: number) => formatAmountInput(amount, formatLocale, amountDecimals);
  const amountPlaceholder = amountInput(0);
  /**
   * What the form says of an amount the write would refuse, judged by the
   * write's own functions (`recordedPaymentAmount`, `depositReturnAmount`)
   * on the number it sends, before anything is sent.
   */
  const amountRefusal = (
    refusal:
      | "amount_invalid"
      | "negative_outside_adjustment"
      | "too_precise"
      | "currency_unsupported"
      | "exceeds_balance",
  ) => {
    switch (refusal) {
      case "negative_outside_adjustment":
        return t("payment.negativeAmountOnlyForAdjustment");
      case "too_precise":
        return t("payment.amountTooPrecise", {
          currency,
          decimals: currencyMinorDigits(currency) ?? 0,
        });
      case "currency_unsupported":
        return t("payment.currencyNotSupported", { currency });
      case "exceeds_balance":
        return t("payment.amountExceedsDeposit");
      case "amount_invalid":
        return t("payment.invalidAmount");
    }
  };
  const queryClient = useQueryClient();
  const router = useRouter();

  const [isLoading, setIsLoading] = useState(false);
  const [ownPaymentModalOpen, setOwnPaymentModalOpen] = useState(false);
  const paymentModalOpen = paymentModalOpenProp ?? ownPaymentModalOpen;
  const setPaymentModalOpen = onPaymentModalOpenChange ?? setOwnPaymentModalOpen;
  const [depositReturnModalOpen, setDepositReturnModalOpen] = useState(false);
  const [damageModalOpen, setDamageModalOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [paymentToDelete, setPaymentToDelete] = useState<Payment | null>(null);
  const [paymentToRefund, setPaymentToRefund] = useState<Payment | null>(null);
  const [onlinePaymentToRefund, setOnlinePaymentToRefund] = useState<string | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [captureModalOpen, setCaptureModalOpen] = useState(false);
  const [releaseDialogOpen, setReleaseDialogOpen] = useState(false);
  const [attemptDialogOpen, setAttemptDialogOpen] = useState(false);
  const [requestPaymentModalOpen, setRequestPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodInfo | null>(null);

  // Form state
  const [paymentType, setPaymentType] = useState<PaymentType>("rental");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethodType, setPaymentMethodType] = useState<PaymentMethod>(defaultPaymentMethod);
  const [paymentNotes, setPaymentNotes] = useState("");
  const [paymentNotesOpen, setPaymentNotesOpen] = useState(false);
  const showPaymentNotes = paymentNotesOpen || paymentNotes !== "";
  const paymentAmountRef = useRef<HTMLInputElement>(null);
  const [captureAmount, setCaptureAmount] = useState("");
  const [captureReason, setCaptureReason] = useState("");

  // Option arrays for selects
  const paymentTypeOptions = [
    { value: "rental", label: t("payment.types.rental") },
    { value: "deposit", label: t("payment.types.deposit") },
    { value: "adjustment", label: t("payment.types.adjustment") },
  ];

  const paymentMethodOptions = [
    { value: "cash", label: t("payment.methods.cash") },
    { value: "card", label: t("payment.methods.card") },
    { value: "transfer", label: t("payment.methods.transfer") },
    { value: "check", label: t("payment.methods.check") },
    { value: "other", label: t("payment.methods.other") },
  ];

  const rental = getReservationRentalAmount({ totalAmount });
  const deposit = parseFloat(depositAmount);
  const depositStatusVal = depositStatusProp || "none";

  const rentalPaid = getRentalPaid(payments, currency);

  // The deposit by the shared refund rule, as the cancellation preview reads it.
  const { collected: depositCollected, returned: depositReturned } = getDepositTotals(payments);

  const damagesPaid = getDamageFees(payments);
  // What "Restituer la caution" suggests: the deposit held, less the damages declared.
  const depositToReturn = getDepositStillToReturn(payments);

  const rentalRemaining = getRentalRemaining({ totalAmount }, rentalPaid, currency);
  const depositRemaining = Math.max(0, deposit - depositCollected);
  const rentalProgress = rental > 0 ? Math.min(100, (rentalPaid / rental) * 100) : 100;
  const depositProgress = deposit > 0 ? Math.min(100, (depositCollected / deposit) * 100) : 100;

  const isRentalFullyPaid = rentalRemaining === 0;
  const isDepositFullyCollected = depositRemaining === 0;
  // Given back, damages kept: nothing is left to return.
  const isDepositFullyReturned =
    depositCollected > 0 && depositToReturn <= 0 && (depositReturned > 0 || damagesPaid > 0);

  // Money is collected on a confirmed, ongoing or completed reservation only: a
  // request or a quote owes nothing yet, a cancelled or refused one gives back
  // what it still holds (RG8).
  const collectsMoney = isMoneyCollectedInStatus(status);
  const closedWithoutRental = isClosedWithoutRental(status);
  // The deposit is "to return" once the items are back or the rental is off.
  const depositDue = status === "completed" || closedWithoutRental;
  const refundablePayments = payments.filter((payment) =>
    isManualPaymentRefundEligible(payment, payments),
  );

  // What each row is (a refund in progress or failed says so), by the one reader.
  const refundStatuses = refundStatusByRow(refunds);
  const readRow = (payment: Payment) => readPaymentRow(payment, refundStatuses);

  // The latest of the rental's online money: the payment received, or a refund of it.
  const onlineTile = onlineRentalTile(payments, refundStatuses);
  const onlineTileState =
    onlineTile?.reading.kind === "refund" ? onlineTile.reading.state : "received";
  const CHECKOUT_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes (matches Stripe expires_at)
  const stripePendingPayment = payments.find(
    (p) =>
      p.method === "stripe" &&
      p.type === "rental" &&
      p.status === "pending" &&
      new Date(p.createdAt).getTime() + CHECKOUT_SESSION_TTL_MS > Date.now(),
  );

  // An authorization the store asked for, which Stripe has not confirmed: asking again
  // asks about that one, never for a second.
  const holdUnconfirmed = payments.some((payment) => depositHoldRowKind(payment) === "unconfirmed");

  // Authorization expiration
  const authorizationExpired = depositAuthorizationExpiresAt
    ? new Date(depositAuthorizationExpiresAt) < new Date()
    : false;

  const authorizationTimeRemaining = depositAuthorizationExpiresAt
    ? formatDistanceToNow(new Date(depositAuthorizationExpiresAt), {
        locale: dateLocale,
        addSuffix: false,
      })
    : null;

  const getAuthorizationProgress = () => {
    if (!depositAuthorizationExpiresAt) return 0;
    const expiresAt = new Date(depositAuthorizationExpiresAt).getTime();
    const now = Date.now();
    const sevenDays = 7 * 24 * 60 * 60 * 1000;
    const createdAt = expiresAt - sevenDays;
    const elapsed = now - createdAt;
    const progress = Math.max(0, Math.min(100, (elapsed / sevenDays) * 100));
    return 100 - progress;
  };

  // Fetch payment method details
  const paymentMethodQuery = useQuery({
    ...orpc.dashboard.reservations.getPaymentMethod.queryOptions({
      input: { reservationId },
    }),
    enabled: !readOnly && Boolean(stripePaymentMethodId && depositStatusVal !== "none"),
  });

  useEffect(() => {
    setPaymentMethod((paymentMethodQuery.data as PaymentMethodInfo | null) || null);
  }, [paymentMethodQuery.data]);

  const recordPaymentMutation = useMutation(
    orpc.dashboard.reservations.recordPayment.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  const deletePaymentMutation = useMutation(
    orpc.dashboard.reservations.deletePayment.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  const returnDepositMutation = useMutation(
    orpc.dashboard.reservations.returnDeposit.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  const recordDamageMutation = useMutation(
    orpc.dashboard.reservations.recordDamage.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  const createHoldMutation = useMutation(
    orpc.dashboard.reservations.createDepositHold.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  const captureHoldMutation = useMutation(
    orpc.dashboard.reservations.captureDepositHold.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  const releaseHoldMutation = useMutation(
    orpc.dashboard.reservations.releaseDepositHold.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  // Money that moved and the attempts that matter (util.payment-history.ts).
  const historyPayments = paymentHistoryRows(payments);

  // The amount the button will record, said on it once it reads as one.
  const typedPaymentAmount = Number(parseAmountInput(paymentAmount));
  const recordAmountLabel =
    paymentAmount.trim() !== "" && Number.isFinite(typedPaymentAmount) && typedPaymentAmount !== 0
      ? money(typedPaymentAmount)
      : null;

  const resetForm = () => {
    setPaymentAmount("");
    setPaymentMethodType("cash");
    setPaymentNotes("");
    setPaymentNotesOpen(false);
  };

  // Payment handlers
  const handleRecordPayment = async () => {
    // As typed, normalised as the action does it: the write judges this text.
    const amount = typedAmount(parseAmountInput(paymentAmount)) ?? "";
    const verdict = recordedPaymentAmount(amount, paymentType, currency);
    if (!verdict.ok) {
      toastManager.add({ title: amountRefusal(verdict.refusal), type: "error" });
      return;
    }

    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.recordPayment,
      properties: { payment_type: paymentType, payment_method: paymentMethodType },
    });

    setIsLoading(true);
    try {
      const result = await recordPaymentMutation.mutateAsync({
        reservationId,
        payload: {
          type: paymentType,
          amount,
          method: paymentMethodType,
          notes: paymentNotes || undefined,
        },
      });

      toastManager.add({
        title: result.invoiceNumber
          ? t("payment.invoiceGenerated", { number: result.invoiceNumber })
          : t("payment.recorded"),
        type: "success",
      });
      // The invoices card is server-rendered; RPC revalidation alone does not
      // refresh it.
      router.refresh();
      handlePaymentModalOpenChange(false, true);
      resetForm();
    } catch (error) {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action: reservationAnalyticsActions.recordPayment,
        properties: { error_code: "record_payment_failed", payment_type: paymentType },
      });
      // The action's own refusal, translated: "exceeds the deposit" for the
      // second of two returns sent together, never a generic failure.
      toastManager.add({ title: tErrors(paymentRefusalKey(error) ?? "generic"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleReturnDeposit = async () => {
    const amount = typedAmount(parseAmountInput(paymentAmount)) ?? "";
    const verdict = depositReturnAmount(amount, currency, depositBalance(payments).returnable);
    if (!verdict.ok) {
      toastManager.add({ title: amountRefusal(verdict.refusal), type: "error" });
      return;
    }

    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.returnDeposit,
      properties: { payment_method: paymentMethodType },
    });

    setIsLoading(true);
    try {
      await returnDepositMutation.mutateAsync({
        reservationId,
        payload: {
          amount,
          method: paymentMethodType,
          notes: paymentNotes || undefined,
        },
      });

      toastManager.add({ title: t("payment.depositReturned"), type: "success" });
      handleDepositReturnModalOpenChange(false, true);
      resetForm();
    } catch (error) {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action: reservationAnalyticsActions.returnDeposit,
        properties: { error_code: "return_deposit_failed" },
      });
      // The action's own refusal, translated: "exceeds the deposit" for the
      // second of two returns sent together, never a generic failure.
      toastManager.add({ title: tErrors(paymentRefusalKey(error) ?? "generic"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleRecordDamage = async () => {
    const amount = typedAmount(parseAmountInput(paymentAmount)) ?? "";
    const verdict = recordedPaymentAmount(amount, "damage", currency);
    if (!verdict.ok) {
      // A damage charge is never negative: the amount is simply not valid.
      const refusal =
        verdict.refusal === "negative_outside_adjustment" ? "amount_invalid" : verdict.refusal;
      toastManager.add({ title: amountRefusal(refusal), type: "error" });
      return;
    }

    if (!paymentNotes.trim()) {
      toastManager.add({ title: t("payment.damageNotesRequired"), type: "error" });
      return;
    }

    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.recordDamage,
      properties: { payment_method: paymentMethodType },
    });

    setIsLoading(true);
    try {
      await recordDamageMutation.mutateAsync({
        reservationId,
        payload: {
          amount,
          method: paymentMethodType,
          notes: paymentNotes,
        },
      });

      toastManager.add({ title: t("payment.damageRecorded"), type: "success" });
      handleDamageModalOpenChange(false, true);
      resetForm();
    } catch (error) {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action: reservationAnalyticsActions.recordDamage,
        properties: { error_code: "record_damage_failed" },
      });
      // The action's own refusal, translated: "exceeds the deposit" for the
      // second of two returns sent together, never a generic failure.
      toastManager.add({ title: tErrors(paymentRefusalKey(error) ?? "generic"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeletePayment = async () => {
    if (!paymentToDelete) return;

    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.deletePayment,
      properties: { payment_type: paymentToDelete.type, payment_method: paymentToDelete.method },
    });

    setIsLoading(true);
    try {
      await deletePaymentMutation.mutateAsync({ paymentId: paymentToDelete.id });
      toastManager.add({ title: t("payment.deleted"), type: "success" });
      setDeleteDialogOpen(false);
      setPaymentToDelete(null);
    } catch (error) {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action: reservationAnalyticsActions.deletePayment,
        properties: { error_code: "delete_payment_failed" },
      });
      toastManager.add({
        title:
          error instanceof Error && error.message === "errors.paymentInvoiced"
            ? tErrors("paymentInvoiced")
            : tErrors("generic"),
        type: "error",
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Deposit authorization handlers
  const handleCreateHold = async () => {
    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.createDepositHold,
    });
    setIsLoading(true);
    try {
      await createHoldMutation.mutateAsync({ reservationId });
      toastManager.add({ title: t("deposit.holdCreated"), type: "success" });
    } catch (error) {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action: reservationAnalyticsActions.createDepositHold,
        properties: { error_code: "create_deposit_hold_failed" },
      });
      // A refusal changes what the page shows: the deposit failed, the customer
      // authorized it meanwhile, or Stripe has not confirmed the request yet.
      await invalidateReservationAll(queryClient, reservationId);
      toastManager.add({
        title:
          error instanceof Error && HOLD_REQUEST_ERRORS.has(error.message)
            ? tErrors(error.message.replace("errors.", ""))
            : tErrors("generic"),
        type: "error",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCapture = async () => {
    // As typed, judged by the capture's own function: the currency's decimals,
    // then the deposit, both in the currency's minor units, never a float.
    const amount = typedAmount(parseAmountInput(captureAmount)) ?? "";
    const verdict = recordedPaymentAmount(amount, "damage", currency);
    if (!verdict.ok) {
      const title =
        verdict.refusal === "too_precise" || verdict.refusal === "currency_unsupported"
          ? amountRefusal(verdict.refusal)
          : t("deposit.invalidCaptureAmount");
      toastManager.add({ title, type: "error" });
      return;
    }

    if (
      currencyMinorOf(verdict.amount, currency) > currencyMinorOf(depositAmount || "0", currency)
    ) {
      toastManager.add({ title: t("deposit.captureExceedsDeposit"), type: "error" });
      return;
    }

    if (!captureReason.trim()) {
      toastManager.add({ title: t("deposit.reasonRequired"), type: "error" });
      return;
    }

    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.captureDepositHold,
    });

    setIsLoading(true);
    try {
      await captureHoldMutation.mutateAsync({
        reservationId,
        payload: {
          amount,
          reason: captureReason,
        },
      });
      toastManager.add({ title: t("deposit.captured"), type: "success" });
      setCaptureModalOpen(false);
      setCaptureAmount("");
      setCaptureReason("");
    } catch (error) {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action: reservationAnalyticsActions.captureDepositHold,
        properties: { error_code: "capture_deposit_hold_failed" },
      });
      toastManager.add({ title: tErrors(paymentRefusalKey(error) ?? "generic"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleRelease = async () => {
    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.releaseDepositHold,
    });
    setIsLoading(true);
    try {
      await releaseHoldMutation.mutateAsync({ reservationId });
      toastManager.add({ title: t("deposit.released"), type: "success" });
      setReleaseDialogOpen(false);
    } catch {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action: reservationAnalyticsActions.releaseDepositHold,
        properties: { error_code: "release_deposit_hold_failed" },
      });
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const openPaymentModal = (type: PaymentType, suggestedAmount?: number) => {
    setPaymentType(type);
    setPaymentAmount(suggestedAmount ? amountInput(suggestedAmount) : "");
    setPaymentModalOpen(true);
  };

  const suggestedReturnAmount = depositToReturn;

  const openDepositReturnModal = (amount = suggestedReturnAmount) => {
    setPaymentAmount(amountInput(amount));
    setDepositReturnModalOpen(true);
  };

  const openDamageModal = (amount?: number) => {
    setPaymentAmount(amount ? amountInput(amount) : "");
    setPaymentNotes("");
    setDamageModalOpen(true);
  };

  // The dialog another part of the page asked for (`paymentAction`), until it closes.
  const requestedActionRef = useRef<PaymentActionKind | null>(null);
  // Effects run again when the page comes back from the Activity it was hidden
  // in: a request already handled is never opened twice.
  const handledActionKeyRef = useRef<number | null>(null);
  const historyRef = useRef<HTMLDivElement>(null);

  const settleRequestedAction = (kinds: PaymentActionKind[], done: boolean) => {
    const kind = requestedActionRef.current;
    if (!kind || !kinds.includes(kind)) return;
    requestedActionRef.current = null;
    onPaymentActionClosed?.({ kind, done });
  };

  const handlePaymentModalOpenChange = (open: boolean, done = false) => {
    setPaymentModalOpen(open);
    // An empty note folds back for the next payment; a typed one stays.
    if (!open) setPaymentNotesOpen(false);
    if (!open) settleRequestedAction(["rental", "deposit"], done);
  };
  const handleDepositReturnModalOpenChange = (open: boolean, done = false) => {
    setDepositReturnModalOpen(open);
    if (!open) settleRequestedAction(["depositReturn"], done);
  };
  const handleDamageModalOpenChange = (open: boolean, done = false) => {
    setDamageModalOpen(open);
    if (!open) settleRequestedAction(["damage"], done);
  };

  /** "Rembourser": the one refundable payment's dialog, else the history to pick from. */
  const openRefund = () => {
    if (refundablePayments.length === 1) {
      setPaymentToRefund(refundablePayments[0]);
      return true;
    }
    setHistoryExpanded(true);
    historyRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    return false;
  };

  const openRequestedAction = useEffectEvent((request: PaymentActionRequest) => {
    if (handledActionKeyRef.current === request.key) return;
    handledActionKeyRef.current = request.key;
    requestedActionRef.current = request.kind;
    switch (request.kind) {
      case "rental":
        openPaymentModal("rental", request.amount ?? rentalRemaining);
        return;
      case "deposit":
        openPaymentModal("deposit", request.amount ?? depositRemaining);
        return;
      case "damage":
        openDamageModal(request.amount);
        return;
      case "depositReturn":
        openDepositReturnModal(request.amount);
        return;
      case "refund":
        // With several payments, the history opens and no dialog will close.
        if (!openRefund()) settleRequestedAction(["refund"], false);
    }
  });

  const paymentActionKey = paymentAction?.key;
  useEffect(() => {
    // Once per request: a new request has a new key.
    if (paymentAction) openRequestedAction(paymentAction);
  }, [paymentActionKey]);

  const getTypeLabel = (type: string) => t(`payment.types.${paymentTypeKey(type)}`);

  // Global payment status
  const isFullyPaid = isRentalFullyPaid && (deposit === 0 || isDepositFullyCollected);
  const hasDepositToReturn = deposit > 0 && depositToReturn > 0;

  return (
    <TooltipProvider>
      {/* `#payment`: where "needs a look" opens a money item (dashboard/inbox). */}
      <Card id="payment" className="scroll-mt-20">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-base flex items-center gap-2">
              <CreditCard className="h-4 w-4" />
              {t("payment.title")}
            </CardTitle>
            {/* The header's own money badge: one reading of the money (RG8). */}
            <PaymentStatusBadge
              status={status}
              rentalAmount={rental}
              rentalPaid={rentalPaid}
              depositAmount={deposit}
              depositCollected={depositCollected}
              depositReturned={depositReturned}
              depositStillToReturn={depositToReturn}
              currency={currency}
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Stripe Payment Pending */}
          {stripePendingPayment && !onlineTile && (
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-full bg-blue-100 dark:bg-blue-900/50">
                    <Loader2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 animate-spin" />
                  </div>
                  <div>
                    <p className="text-sm font-medium">{t("onlinePayment.paymentInProgress")}</p>
                    <p className="text-xs text-muted-foreground">
                      {t("onlinePayment.paymentInProgressDescription")}
                    </p>
                  </div>
                </div>
                <span className="text-sm font-semibold text-blue-700 dark:text-blue-400">
                  {money(stripePendingPayment.amount)}
                </span>
              </div>
            </div>
          )}

          {/* The rental's latest online money: received, or given back (in progress, failed). */}
          {onlineTile && (
            <div className={cn("p-3 rounded-xl", ONLINE_TILE[onlineTileState].box)}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50">
                    <Wifi className="h-3.5 w-3.5 text-success dark:text-emerald-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-medium">{t(ONLINE_TILE[onlineTileState].label)}</p>
                      {onlineTileState === "failed" && (
                        <Badge variant="expired" className="h-4 px-1 text-[9px] border-0">
                          {t("payment.statusFailed")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {onlineTile.payment.paidAt
                        ? formatStoreDate(
                            new Date(onlineTile.payment.paidAt),
                            timezone,
                            "SHORT_DATE_AT_TIME",
                            formatLocale,
                          )
                        : ""}
                    </p>
                  </div>
                </div>
                <span className={cn("text-sm font-semibold", ONLINE_TILE[onlineTileState].amount)}>
                  {ONLINE_TILE[onlineTileState].sign}
                  {money(onlineTile.payment.amount)}
                </span>
              </div>
            </div>
          )}

          {/* Rental: its amount and state, then its gauge across the section
              (full once paid), its action at the end while owed. */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{t("payment.rental")}</span>
              {isRentalFullyPaid ? (
                <span className="flex items-center gap-2 text-sm tabular-nums">
                  {money(rental)}
                  {/* Its state as a filled tick; the word on hover and for readers. */}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <span
                          role="img"
                          aria-label={t("payment.paid")}
                          className="inline-flex text-success dark:text-emerald-400"
                        />
                      }
                    >
                      <SuccessSolidIcon className="size-4" />
                    </TooltipTrigger>
                    <TooltipContent>{t("payment.paid")}</TooltipContent>
                  </Tooltip>
                </span>
              ) : (
                <span className="text-sm text-muted-foreground tabular-nums">
                  {collectsMoney ? `${money(rentalPaid)} / ${money(rental)}` : money(rental)}
                </span>
              )}
            </div>
            {collectsMoney && (
              <div className="flex items-center gap-2">
                {/* Grey track, green for the money collected */}
                <Progress
                  // Server and browser would format the percentage each in its own locale.
                  locale={formatLocale}
                  value={rentalProgress}
                  aria-label={t("payment.rental")}
                  className="flex-1"
                >
                  <ProgressTrack className="h-2">
                    <ProgressIndicator className="bg-emerald-500 dark:bg-emerald-400" />
                  </ProgressTrack>
                </Progress>
                {!isRentalFullyPaid && (
                  <span className="flex shrink-0 justify-end">
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            disabled={readOnly}
                            size="icon"
                            variant="outline"
                            className="size-7 in-[.theme-lagon]:size-7 max-sm:size-11 in-[.theme-lagon]:max-sm:size-11"
                            aria-label={t("payment.recordRental")}
                            onClick={() => openPaymentModal("rental", rentalRemaining)}
                          />
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </TooltipTrigger>
                      <TooltipContent>{t("payment.recordRental")}</TooltipContent>
                    </Tooltip>
                  </span>
                )}
              </div>
            )}
            {/* Cancelled or refused: what the store still holds goes back */}
            {closedWithoutRental && rentalPaid > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 p-2.5 text-sm">
                <span>
                  {t("paymentBadge.toRefund")}
                  <span className="ml-2 font-medium tabular-nums">{money(rentalPaid)}</span>
                </span>
                {refundablePayments.length > 0 && (
                  <Button
                    disabled={readOnly}
                    size="sm"
                    variant="outline"
                    className="max-sm:h-11"
                    onClick={() => openRefund()}
                  >
                    {t("payment.refundAction")}
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Deposit: collected out of due while owed; then held, then returned */}
          {deposit > 0 && (
            <div data-reservation-deposit className="@container space-y-2 pt-3 border-t">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">{t("payment.deposit")}</span>
                {depositCollected > 0 && (isDepositFullyCollected || !collectsMoney) ? (
                  <span className="flex items-center gap-2 text-sm tabular-nums">
                    {money(depositCollected)}
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <span
                            role="img"
                            aria-label={`${t("payment.deposit")} ${
                              isDepositFullyReturned ? t("payment.returned") : t("payment.collected")
                            }`}
                            className="inline-flex text-success dark:text-emerald-400"
                          />
                        }
                      >
                        <SuccessSolidIcon className="size-4" />
                      </TooltipTrigger>
                      <TooltipContent className="first-letter:uppercase">
                        {isDepositFullyReturned ? t("payment.returned") : t("payment.collected")}
                      </TooltipContent>
                    </Tooltip>
                  </span>
                ) : (
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {collectsMoney
                      ? `${money(depositCollected)} / ${money(deposit)}`
                      : money(deposit)}
                  </span>
                )}
              </div>

              {collectsMoney && (
                <div className="flex items-center gap-2">
                  <Progress
                    locale={formatLocale}
                    value={depositProgress}
                    aria-label={t("payment.deposit")}
                    className="flex-1"
                  >
                    <ProgressTrack className="h-2">
                      <ProgressIndicator className="bg-emerald-500 dark:bg-emerald-400" />
                    </ProgressTrack>
                  </Progress>
                  {/* Its action at the gauge's end while owed: collect. */}
                  {!isDepositFullyCollected && (
                  <span className="flex shrink-0 justify-end">
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              disabled={readOnly}
                              size="icon"
                              variant="outline"
                              className="size-7 in-[.theme-lagon]:size-7 max-sm:size-11 in-[.theme-lagon]:max-sm:size-11"
                              aria-label={t("payment.recordDeposit")}
                              onClick={() => openPaymentModal("deposit", depositRemaining)}
                            />
                          }
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </TooltipTrigger>
                        <TooltipContent>{t("payment.recordDeposit")}</TooltipContent>
                      </Tooltip>
                  </span>
                  )}
                </div>
              )}

              {/* What left the deposit, and what is still to give back once due */}
              {((depositCollected > 0 && (depositReturned > 0 || damagesPaid > 0)) ||
                (depositDue && depositToReturn > 0)) && (
                <div className="space-y-1.5 rounded-xl bg-muted/50 p-2.5 text-sm">
                  {depositCollected > 0 && damagesPaid > 0 && (
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">{t("payment.damagesDeducted")}</span>
                      <span className="tabular-nums">-{money(damagesPaid)}</span>
                    </div>
                  )}
                  {depositReturned > 0 && (
                    <div className="flex justify-between gap-3">
                      <span className="text-muted-foreground">
                        {t("payment.types.depositReturn")}
                      </span>
                      <span className="tabular-nums">-{money(depositReturned)}</span>
                    </div>
                  )}
                  {depositDue && depositToReturn > 0 && (
                    <div className="flex justify-between gap-3 font-medium">
                      <span>{t("payment.amountToReturn")}</span>
                      <span className="tabular-nums">{money(depositToReturn)}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Giving it back: one full-width button in the deposit's block;
                  once completed, beside declaring damages. */}
              {depositToReturn > 0 &&
                (status === "completed" ? (
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      disabled={readOnly}
                      size="sm"
                      variant="outline"
                      className="max-sm:h-11"
                      onClick={() => openDamageModal()}
                    >
                      <AlertCircle data-slot="icon" />
                      {t("payment.recordDamage")}
                    </Button>
                    <Button
                      disabled={readOnly}
                      size="sm"
                      variant="outline"
                      className="max-sm:h-11"
                      onClick={() => openDepositReturnModal()}
                    >
                      <ArrowDownLeft data-slot="icon" />
                      {t("payment.returnDeposit")}
                    </Button>
                  </div>
                ) : (
                  <Button
                    disabled={readOnly}
                    variant="outline"
                    className="w-full max-sm:h-11"
                    onClick={() => openDepositReturnModal()}
                  >
                    <ArrowDownLeft data-slot="icon" />
                    {t("payment.returnDeposit")}
                  </Button>
                ))}

              {/* Empreinte Bancaire (Authorization) */}
              {(depositStatusVal === "card_saved" || depositStatusVal === "authorized") && (
                <div
                  className={cn(
                    "p-3 rounded-xl",
                    depositStatusVal === "authorized" && !authorizationExpired
                      ? "bg-amber-50 dark:bg-amber-950/30"
                      : depositStatusVal === "authorized" && authorizationExpired
                        ? "bg-red-50 dark:bg-red-950/30"
                        : "bg-blue-50 dark:bg-blue-950/30",
                  )}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck
                        className={cn(
                          "h-4 w-4",
                          depositStatusVal === "authorized" && !authorizationExpired
                            ? "text-amber-600 dark:text-amber-400"
                            : depositStatusVal === "authorized" && authorizationExpired
                              ? "text-red-600 dark:text-red-400"
                              : "text-blue-600 dark:text-blue-400",
                        )}
                      />
                      <span className="text-sm font-medium">
                        {depositStatusVal === "authorized"
                          ? t("deposit.status.authorized")
                          : t("deposit.status.cardSaved")}
                      </span>
                    </div>
                    {paymentMethod && (
                      <span className="text-xs text-muted-foreground">
                        {paymentMethod.brand ? cardBrandLabel(paymentMethod.brand) : null} ****
                        {paymentMethod.last4}
                      </span>
                    )}
                  </div>

                  {depositStatusVal === "authorized" && depositAuthorizationExpiresAt && (
                    <div className="space-y-2 mb-3">
                      <div className="flex items-center gap-2">
                        <Clock
                          className={cn(
                            "h-3.5 w-3.5",
                            authorizationExpired ? "text-red-500" : "text-amber-500",
                          )}
                        />
                        <span
                          className={cn(
                            "text-xs",
                            authorizationExpired
                              ? "text-red-600 dark:text-red-400"
                              : "text-amber-600 dark:text-amber-400",
                          )}
                        >
                          {authorizationExpired
                            ? t("deposit.expired")
                            : t("deposit.expiresIn", { time: authorizationTimeRemaining ?? "" })}
                        </span>
                      </div>
                      {!authorizationExpired && (
                        <Progress
                          locale={formatLocale}
                          // Whole percent: the server and the browser read the clock apart.
                          value={Math.round(getAuthorizationProgress())}
                          className="h-1"
                        />
                      )}
                    </div>
                  )}

                  {depositStatusVal === "card_saved" && holdUnconfirmed && (
                    <div className="mb-3 space-y-2">
                      <p className="text-xs text-amber-700 dark:text-amber-400">
                        {tErrors("stripe.authorizationUnconfirmed")}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={readOnly}
                        onClick={() => setAttemptDialogOpen(true)}
                      >
                        {t("deposit.unconfirmed.open")}
                      </Button>
                      <DepositAttemptDialog
                        reservationId={reservationId}
                        open={attemptDialogOpen}
                        onOpenChange={setAttemptDialogOpen}
                      />
                    </div>
                  )}

                  <div className="flex gap-2">
                    {depositStatusVal === "card_saved" && (
                      <Button
                        disabled={readOnly}
                        onClick={handleCreateHold}
                        isPending={isLoading}
                        className="flex-1"
                      >
                        <ShieldCheck data-slot="icon" />
                        {t("deposit.createHold")}
                      </Button>
                    )}

                    {depositStatusVal === "authorized" && !authorizationExpired && (
                      <>
                        <Button
                          variant="outline"
                          onClick={() => setReleaseDialogOpen(true)}
                          disabled={readOnly || isLoading}
                          className="flex-1"
                        >
                          <Check className="mr-2 h-3.5 w-3.5" />
                          {t("deposit.release")}
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() => {
                            setCaptureAmount(amountInput(deposit));
                            setCaptureModalOpen(true);
                          }}
                          disabled={readOnly || isLoading}
                          className="flex-1"
                        >
                          <Banknote className="mr-2 h-3.5 w-3.5" />
                          {t("deposit.capture")}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Released/Captured status */}
              {depositStatusVal === "released" && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30">
                  <Check className="h-4 w-4 text-success" />
                  <span className="text-sm text-emerald-700 dark:text-emerald-400">
                    {t("deposit.releasedDescription")}
                  </span>
                </div>
              )}

              {depositStatusVal === "captured" && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-red-50 dark:bg-red-950/30">
                  <Banknote className="h-4 w-4 text-red-500" />
                  <span className="text-sm text-red-700 dark:text-red-400">
                    {t("deposit.capturedDescription")}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Damages with no deposit to take them from */}
          {damagesPaid > 0 && (deposit === 0 || depositCollected === 0) && (
            <div className="flex items-center justify-between gap-3 pt-3 border-t text-sm">
              <span className="font-medium">{t("payment.damages")}</span>
              <span className="tabular-nums">{money(damagesPaid)}</span>
            </div>
          )}

          {/* Request Payment Button: only while money is owed */}
          {collectsMoney &&
            stripeConfigured &&
            (rentalRemaining >= 0.5 ||
              (deposit > 0 &&
                !isDepositFullyCollected &&
                depositStatusVal !== "authorized" &&
                depositStatusVal !== "captured")) && (
              <Button
                disabled={readOnly}
                variant="outline"
                className="w-full text-xs border-primary/50 text-primary hover:bg-primary/5"
                onClick={() => setRequestPaymentModalOpen(true)}
              >
                <Send className="h-3.5 w-3.5 mr-1.5" />
                {t("payment.requestPayment")}
              </Button>
            )}

          {/* The payments one by one, folded: each with its own menu (refund,
              delete). Unfolded on demand, or by "Rembourser" picking one. */}
          {historyPayments.length > 0 && (
            <div className="pt-3 border-t">
              <button
                type="button"
                aria-expanded={historyExpanded}
                aria-controls="reservation-payment-history"
                onClick={() => setHistoryExpanded(!historyExpanded)}
                className="flex min-h-8 items-center justify-between w-full rounded-md text-xs text-muted-foreground hover:text-foreground transition-colors max-sm:min-h-11"
              >
                <span>
                  {t("payment.history")} ({historyPayments.length})
                </span>
                <ChevronDown
                  className={cn("h-3.5 w-3.5 transition-transform", historyExpanded && "rotate-180")}
                />
              </button>

              <div
                ref={historyRef}
                id="reservation-payment-history"
                hidden={!historyExpanded}
                className="scroll-mt-24"
              >
                <div className="divide-y">
                  {historyPayments.map((payment) => {
                    const reading = readRow(payment);
                    const refundState = reading.kind === "refund" ? reading.state : null;
                    const refundFailure = stripeRefundFailureOf(payment, refunds);
                    const stripeRefund =
                      payment.method === "stripe"
                        ? stripeRefundAvailability(payment, {
                            payments,
                            refunds,
                            disputes,
                            canRefund: stripeAccess.canRefund,
                          })
                        : null;
                    const opensRowInStripe = payment.method === "stripe" && opensInStripe(payment);
                    const hasStripeActions =
                      stripeRefund !== null && (stripeRefund.state !== "hidden" || opensRowInStripe);
                    return (
                      <div key={payment.id} className="flex items-center gap-3 py-2.5 text-xs">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <div
                            className={cn(
                              "flex shrink-0 items-center justify-center w-6 h-6 rounded-full",
                              payment.method === "stripe" ? "bg-[#635BFF]/10" : "bg-muted",
                            )}
                          >
                            {METHOD_ICONS[payment.method]}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium">{getTypeLabel(payment.type)}</span>
                              {payment.method === "stripe" && (
                                <Badge variant="submitted" className="h-4 px-1 text-[9px] border-0">
                                  Stripe
                                </Badge>
                              )}
                              {payment.status === "authorized" &&
                                depositHoldRowKind(payment) !== "release_pending" && (
                                  <Badge variant="pending" className="h-4 px-1 text-[9px] border-0">
                                    {t("payment.statusAuthorized")}
                                  </Badge>
                                )}
                              {depositHoldRowKind(payment) === "release_pending" && (
                                <Badge variant="expired" className="h-4 px-1 text-[9px] border-0">
                                  {t("payment.statusReleasePending")}
                                </Badge>
                              )}
                              {(depositHoldRowKind(payment) === "failed" ||
                                refundState === "failed") && (
                                <Badge variant="expired" className="h-4 px-1 text-[9px] border-0">
                                  {t("payment.statusFailed")}
                                </Badge>
                              )}
                              {/* Refunded in full as Stripe counts it: said refunded once known made */}
                              {payment.status === "refunded" && (
                                <Badge variant="expired" className="h-4 px-1 text-[9px] border-0">
                                  {t(
                                    REFUNDED_PAYMENT_LABEL[
                                      refundedPaymentState(payment, payments, refunds)
                                    ],
                                  )}
                                </Badge>
                              )}
                              {refundState === "processing" || refundState === "issued" ? (
                                <Badge variant="progress" className="h-4 px-1 text-[9px] border-0">
                                  {t(
                                    refundState === "processing"
                                      ? "payment.refundProcessing"
                                      : "payment.refundIssued",
                                  )}
                                </Badge>
                              ) : (
                                refundState &&
                                payment.type !== "deposit_return" && (
                                  <Badge variant="expired" className="h-4 px-1 text-[9px] border-0">
                                    {t("payment.refundBadge")}
                                  </Badge>
                                )
                              )}
                              {payment.status === "cancelled" && (
                                <Badge variant="expired" className="h-4 px-1 text-[9px] border-0">
                                  {t("payment.statusCancelled")}
                                </Badge>
                              )}
                            </div>
                            <p className="truncate text-[10px] text-muted-foreground">
                              {payment.paidAt
                                ? formatStoreDate(
                                    new Date(payment.paidAt),
                                    timezone,
                                    "TIMESTAMP",
                                    formatLocale,
                                  )
                                : "-"}
                            </p>
                            {refundFailure && (
                              <p className="text-[10px] text-destructive">
                                {t("payment.stripeRefund.failedRow", {
                                  reason: t(`payment.stripeRefund.failures.${refundFailure}`),
                                })}
                              </p>
                            )}
                          </div>
                        </div>
                        {/* The amount in its own column, right-aligned */}
                        <span
                          className={cn(
                            "shrink-0 text-right font-medium tabular-nums whitespace-nowrap",
                            // Green is money collected; money given back stays neutral.
                            payment.status === "completed" &&
                              payment.type !== "deposit_hold" &&
                              !refundState &&
                              parseFloat(payment.amount) > 0 &&
                              "text-badge-success-foreground",
                            // A refund Stripe has not settled yet reads as pending.
                            (refundState === "processing" || refundState === "issued") &&
                              "text-muted-foreground",
                            (payment.status === "cancelled" ||
                              depositHoldRowKind(payment) === "failed" ||
                              refundState === "failed") &&
                              "text-muted-foreground line-through",
                            depositHoldRowKind(payment) === "release_pending" &&
                              "text-muted-foreground",
                          )}
                        >
                          {refundState === "failed"
                            ? ""
                            : refundState
                              ? "-"
                              : payment.type === "adjustment"
                                ? parseFloat(payment.amount) < 0
                                  ? ""
                                  : "+"
                                : "+"}
                          {money(payment.amount)}
                        </span>
                        {/* Refund and delete, grouped in the row's own menu; an online
                            payment's menu refunds it through Stripe or opens it there. */}
                        {hasStripeActions && stripeRefund ? (
                          <StripePaymentRowActions
                            paymentId={payment.id}
                            refund={stripeRefund}
                            opensInStripe={opensRowInStripe}
                            canOpenStripe={stripeAccess.canOpenStripe}
                            dashboardKind={stripeAccess.dashboardKind}
                            readOnly={readOnly}
                            onRefund={() => setOnlinePaymentToRefund(payment.id)}
                          />
                        ) : isManualPaymentRefundEligible(payment, payments) ||
                          payment.method !== "stripe" ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              disabled={readOnly}
                              render={
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 shrink-0 text-muted-foreground max-sm:size-11"
                                  aria-label={`${tCommon("actions")} · ${getTypeLabel(payment.type)} ${money(payment.amount)}`}
                                />
                              }
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              {isManualPaymentRefundEligible(payment, payments) && (
                                <DropdownMenuItem onClick={() => setPaymentToRefund(payment)}>
                                  <ArrowDownLeft className="h-4 w-4 mr-2" />
                                  {t("payment.refundAction")}
                                </DropdownMenuItem>
                              )}
                              {payment.method !== "stripe" && (
                                <DropdownMenuItem
                                  variant="destructive"
                                  onClick={() => {
                                    setPaymentToDelete(payment);
                                    setDeleteDialogOpen(true);
                                  }}
                                >
                                  <Trash2 className="h-4 w-4 mr-2" />
                                  {tCommon("delete")}
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : (
                          // Keeps the amounts aligned on a row without actions.
                          <span aria-hidden className="h-7 w-7 shrink-0 max-sm:w-11" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Niveau-B referral nudge at the satisfaction moment (reservation fully paid). */}
      {!readOnly && isFullyPaid && !hasDepositToReturn ? <ReferralNudge className="mt-4" /> : null}

      {/* Record Payment Modal: what is being paid at the top (a tap to change
          it), the amount large and ready to type, the method in one tap, the
          note only on demand. Enter records. */}
      <Dialog open={paymentModalOpen} onOpenChange={(open) => handlePaymentModalOpenChange(open)}>
        <DialogPopup className="max-w-sm" initialFocus={paymentAmountRef}>
          <DialogHeader sky="green">
            <DialogIcon tone="primary">
              <CreditCard />
            </DialogIcon>
            <DialogTitle>{t("payment.recordPayment")}</DialogTitle>
            <DialogDescription>
              {paymentType === "rental"
                ? t("payment.recordRentalDescription")
                : paymentType === "adjustment"
                  ? t("payment.recordAdjustmentDescription")
                  : t("payment.recordDepositDescription")}
            </DialogDescription>
          </DialogHeader>

          <form
            id="record-payment-form"
            className="contents"
            onSubmit={(event) => {
              event.preventDefault();
              if (!readOnly && !isLoading) void handleRecordPayment();
            }}
          >
            <DialogPanel>
              <div className="space-y-5">
                {/* What is paid: a segmented choice, set by the button that
                    opened the dialog. */}
                <ToggleGroup
                  aria-label={t("payment.type")}
                  variant="outline"
                  className="w-full"
                  value={[paymentType]}
                  onValueChange={(groupValue) => {
                    const type = groupValue[0] as PaymentType | undefined;
                    if (type) setPaymentType(type);
                  }}
                >
                  {paymentTypeOptions.map((option) => (
                    <ToggleGroupItem
                      key={option.value}
                      value={option.value}
                      className="h-11 flex-1 px-2 text-sm sm:h-9"
                    >
                      {option.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>

                <div className="space-y-1.5">
                  <Label htmlFor="record-payment-amount">{t("payment.amount")}</Label>
                  <div className="relative">
                    <Input
                      id="record-payment-amount"
                      ref={paymentAmountRef}
                      type="text"
                      // A negative adjustment needs the minus key a decimal pad lacks.
                      inputMode={paymentType === "adjustment" ? "text" : "decimal"}
                      autoComplete="off"
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(e.target.value)}
                      onFocus={(e) => e.currentTarget.select()}
                      placeholder={
                        paymentType === "adjustment" ? `-${amountPlaceholder}` : amountPlaceholder
                      }
                      className="h-14 pr-10 text-2xl font-semibold tabular-nums sm:text-2xl *:h-full"
                    />
                    <span className="text-muted-foreground absolute top-1/2 right-4 -translate-y-1/2 text-lg">
                      {currencySymbol}
                    </span>
                  </div>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {paymentType === "adjustment"
                      ? t("payment.adjustmentHint")
                      : paymentType === "rental"
                        ? t("payment.rentalRemaining", {
                            formattedAmount: money(rentalRemaining),
                          })
                        : t("payment.depositRemaining", {
                            formattedAmount: money(depositRemaining),
                          })}
                  </p>
                </div>

                {/* How: every method in sight, one tap. */}
                <div className="space-y-1.5">
                  <Label id="record-payment-method">{t("payment.method")}</Label>
                  <ToggleGroup
                    aria-labelledby="record-payment-method"
                    variant="outline"
                    className="flex w-full flex-wrap gap-2"
                    value={[paymentMethodType]}
                    onValueChange={(groupValue) => {
                      const method = groupValue[0] as PaymentMethod | undefined;
                      if (method) setPaymentMethodType(method);
                    }}
                  >
                    {paymentMethodOptions.map((option) => (
                      <ToggleGroupItem
                        key={option.value}
                        value={option.value}
                        className="data-pressed:border-primary data-pressed:bg-primary/8 data-pressed:text-primary dark:data-pressed:text-lagon-300 h-11 grow basis-[calc(50%-0.25rem)] justify-center gap-2 rounded-lg! border! px-3 text-sm sm:h-10 sm:basis-auto"
                      >
                        {METHOD_ICONS[option.value]}
                        <span>{option.label}</span>
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>

                {/* The note on demand; one already typed stays open. */}
                {showPaymentNotes ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="record-payment-notes">
                      {t("payment.notes")}
                      <span className="text-muted-foreground ml-1 font-normal">
                        ({tCommon("optional")})
                      </span>
                    </Label>
                    <Textarea
                      id="record-payment-notes"
                      value={paymentNotes}
                      onChange={(e) => setPaymentNotes(e.target.value)}
                      placeholder={t("payment.notesPlaceholder")}
                      rows={2}
                      className="resize-none"
                      autoFocus
                    />
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-primary hover:text-primary -ml-2.5 max-sm:h-11"
                    onClick={() => setPaymentNotesOpen(true)}
                  >
                    <Plus data-slot="icon" className="size-4" />
                    {tCustomers("notes.add")}
                  </Button>
                )}
              </div>
            </DialogPanel>
          </form>

          <DialogFooter variant="stacked">
            <Button
              type="button"
              disabled={readOnly}
              variant="ghost"
              size="lg"
              onClick={() => handlePaymentModalOpenChange(false)}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="submit"
              size="xl"
              form="record-payment-form"
              disabled={readOnly}
              isPending={isLoading}
              className="tabular-nums"
            >
              <Check data-slot="icon" />
              {recordAmountLabel
                ? `${t("payment.record")} · ${recordAmountLabel}`
                : t("payment.record")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Return Deposit Modal */}
      <Dialog
        open={depositReturnModalOpen}
        onOpenChange={(open) => handleDepositReturnModalOpenChange(open)}
      >
        <DialogPopup className="max-w-sm">
          <DialogHeader sky="green">
            <DialogIcon tone="primary">
              <ArrowDownLeft />
            </DialogIcon>
            <DialogTitle>{t("payment.returnDeposit")}</DialogTitle>
            <DialogDescription>{t("payment.returnDepositDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-muted space-y-2 text-sm">
                <div className="flex justify-between">
                  <span>{t("payment.depositCollected")}</span>
                  <span className="font-medium">{money(depositCollected)}</span>
                </div>
                {depositReturned > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("payment.alreadyReturned")}</span>
                    <span>-{money(depositReturned)}</span>
                  </div>
                )}
                {damagesPaid > 0 && (
                  <div className="flex justify-between text-red-600 dark:text-red-400">
                    <span>{t("payment.damagesDeducted")}</span>
                    <span>-{money(damagesPaid)}</span>
                  </div>
                )}
                <div className="border-t pt-2 flex justify-between font-medium">
                  <span>{t("payment.suggestedReturn")}</span>
                  <span className="text-badge-success-foreground">
                    {money(suggestedReturnAmount)}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t("payment.amountToReturn")}</Label>
                <div className="relative">
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={t("payment.amountToReturn")}
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    placeholder={amountPlaceholder}
                    className="pr-8"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                    {currencySymbol}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t("payment.method")}</Label>
                <Select
                  value={paymentMethodType}
                  onValueChange={(v) => {
                    if (v !== null) setPaymentMethodType(v as PaymentMethod);
                  }}
                >
                  <SelectTrigger aria-label={t("payment.method")}>
                    <SelectValue>
                      {paymentMethodOptions.find((o) => o.value === paymentMethodType)?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {paymentMethodOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value} label={option.label}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>
                  {t("payment.notes")}
                  <span className="text-muted-foreground font-normal ml-1">
                    ({tCommon("optional")})
                  </span>
                </Label>
                <Textarea
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder={t("payment.returnNotesPlaceholder")}
                  rows={2}
                  className="resize-none"
                />
              </div>
            </div>
          </DialogPanel>

          <DialogFooter variant="stacked">
            <Button
              disabled={readOnly}
              variant="ghost"
              size="lg"
              onClick={() => handleDepositReturnModalOpenChange(false)}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              disabled={readOnly}
              size="xl"
              onClick={handleReturnDeposit}
              isPending={isLoading}
            >
              {t("payment.return")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Record Damage Modal */}
      <Dialog open={damageModalOpen} onOpenChange={(open) => handleDamageModalOpenChange(open)}>
        <DialogPopup className="max-w-sm">
          <DialogHeader sky="green">
            <DialogIcon tone="warning">
              <AlertCircle />
            </DialogIcon>
            <DialogTitle>{t("payment.recordDamage")}</DialogTitle>
            <DialogDescription>{t("payment.recordDamageDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>{t("payment.damageAmount")}</Label>
                <div className="relative">
                  <Input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={t("payment.damageAmount")}
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    placeholder={amountPlaceholder}
                    className="pr-8"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                    {currencySymbol}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t("payment.method")}</Label>
                <Select
                  value={paymentMethodType}
                  onValueChange={(v) => {
                    if (v !== null) setPaymentMethodType(v as PaymentMethod);
                  }}
                >
                  <SelectTrigger aria-label={t("payment.method")}>
                    <SelectValue>
                      {paymentMethodOptions.find((o) => o.value === paymentMethodType)?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {paymentMethodOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value} label={option.label}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>
                  {t("payment.damageDescription")} <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder={t("payment.damageNotesPlaceholder")}
                  rows={3}
                  className="resize-none"
                />
                <p className="text-xs text-muted-foreground">{t("payment.damageNotesHint")}</p>
              </div>
            </div>
          </DialogPanel>

          <DialogFooter variant="stacked">
            <Button
              disabled={readOnly}
              variant="ghost"
              size="lg"
              onClick={() => handleDamageModalOpenChange(false)}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              disabled={readOnly}
              size="xl"
              onClick={handleRecordDamage}
              isPending={isLoading}
              variant="destructive"
            >
              {t("payment.recordDamage")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {paymentToRefund && isManualPaymentMethod(paymentToRefund.method) && (
        <ManualPaymentRefundDialog
          reservationId={reservationId}
          paymentId={paymentToRefund.id}
          remainingAmount={getRemainingRefundableAmount(paymentToRefund, payments)}
          currency={normalizeCurrency(paymentToRefund.currency, currency)}
          defaultMethod={paymentToRefund.method}
          onRefunded={() => settleRequestedAction(["refund"], true)}
          onClose={() => {
            setPaymentToRefund(null);
            settleRequestedAction(["refund"], false);
          }}
        />
      )}

      {onlinePaymentToRefund && (
        <StripeRefundDialog
          paymentId={onlinePaymentToRefund}
          reservationId={reservationId}
          reservationStatus={status}
          customerName={`${customer.firstName} ${customer.lastName}`.trim()}
          onClose={() => setOnlinePaymentToRefund(null)}
        />
      )}

      <PendingStripeRefundsWatcher
        reservationId={reservationId}
        refunds={refunds}
        enabled={!readOnly}
      />

      {/* Delete Payment Confirmation */}
      {/* Stays open while the payment is deleted: closing first would hide
          the spinner and a refusal would land with nothing on screen. It
          closes from handleDeletePayment once the deletion went through. */}
      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={(next) => (next || !isLoading) && setDeleteDialogOpen(next)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogIcon tone="destructive">
              <Trash2 />
            </AlertDialogIcon>
            <AlertDialogTitle>{t("payment.deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {/* Which payment, as its row reads it: kind, method, amount. */}
              {paymentToDelete && (
                <span className="mb-1 block font-medium text-foreground tabular-nums">
                  {getTypeLabel(paymentToDelete.type)} ·{" "}
                  {t(`payment.methods.${paymentToDelete.method}`)} ·{" "}
                  {money(paymentToDelete.amount)}
                </span>
              )}
              {t("payment.deleteConfirmDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose
              render={<Button disabled={readOnly || isLoading} variant="ghost" size="lg" />}
            >
              {tCommon("cancel")}
            </AlertDialogClose>
            <Button
              disabled={readOnly}
              variant="destructive"
              size="xl"
              isPending={isLoading}
              onClick={handleDeletePayment}
            >
              {tCommon("delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Capture Deposit Modal */}
      <Dialog open={captureModalOpen} onOpenChange={setCaptureModalOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogIcon tone="destructive">
              <AlertCircle />
            </DialogIcon>
            <DialogTitle>{t("deposit.captureTitle")}</DialogTitle>
            <DialogDescription>{t("deposit.captureDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-muted text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("deposit.maxCapturable")}</span>
                  <span className="font-medium">{money(deposit)}</span>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="captureAmount">{t("deposit.captureAmount")}</Label>
                <div className="relative">
                  <Input
                    id="captureAmount"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={captureAmount}
                    onChange={(e) => setCaptureAmount(e.target.value)}
                    placeholder={amountPlaceholder}
                    className="pr-12"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                    {currencySymbol}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="captureReason">
                  {t("deposit.captureReason")} <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  id="captureReason"
                  value={captureReason}
                  onChange={(e) => setCaptureReason(e.target.value)}
                  placeholder={t("deposit.captureReasonPlaceholder")}
                  rows={3}
                  className="resize-none"
                />
                <p className="text-xs text-muted-foreground">{t("deposit.captureReasonHint")}</p>
              </div>
            </div>
          </DialogPanel>

          <DialogFooter variant="stacked">
            <Button
              variant="ghost"
              size="lg"
              onClick={() => setCaptureModalOpen(false)}
              disabled={readOnly || isLoading}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              disabled={readOnly}
              variant="destructive"
              size="xl"
              onClick={handleCapture}
              isPending={isLoading}
            >
              {t("deposit.confirmCapture")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Release Deposit Confirmation */}
      <AlertDialog open={releaseDialogOpen} onOpenChange={setReleaseDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader sky="green">
            <AlertDialogIcon tone="success">
              <ShieldCheck />
            </AlertDialogIcon>
            <AlertDialogTitle>{t("deposit.releaseTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deposit.releaseDescription", {
                amount: money(deposit),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose
              render={<Button disabled={readOnly} variant="ghost" size="lg" />}
              disabled={isLoading}
            >
              {tCommon("cancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={
                <Button
                  disabled={readOnly}
                  size="xl"
                  className="bg-emerald-600 text-white hover:bg-emerald-700"
                />
              }
              onClick={handleRelease}
              disabled={isLoading}
            >
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t("deposit.confirmRelease")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Request Payment Modal */}
      <RequestPaymentModal
        open={requestPaymentModalOpen}
        onOpenChange={setRequestPaymentModalOpen}
        reservationId={reservationId}
        reservationNumber={reservationNumber}
        customer={customer}
        totalAmount={rental}
        paidAmount={rentalPaid}
        depositAmount={deposit}
        depositStatus={depositStatusVal}
        currency={currency}
        stripeConfigured={stripeConfigured}
      />
    </TooltipProvider>
  );
}

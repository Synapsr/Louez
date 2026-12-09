"use client";

import { useRouter } from "next/navigation";
import { ArrowDownLeftSolidIcon, CheckSolidIcon, ReviewSolidIcon } from "@louez/ui/icons";
import { useState, useEffect } from "react";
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
  ChevronUp,
  Shield,
  ShieldCheck,
  Clock,
  Wifi,
  Send,
} from "lucide-react";
import { toastManager } from "@louez/ui";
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
  DialogTitle,
} from "@louez/ui";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { Input } from "@louez/ui";
import { Label } from "@louez/ui";
import { Textarea } from "@louez/ui";
import { Progress } from "@louez/ui";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import {
  cn,
  currencyMinorDigits,
  depositHoldRowKind,
  getCurrencySymbol,
  getSettledPaymentAmount,
  isPaymentReceipt,
  normalizeCurrency,
  getRentalRemaining,
  getReservationRentalAmount,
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
  getDepositTotals,
  getRentalPaid,
  readPaymentRow,
  refundedPaymentState,
  refundStatusByRow,
} from "@/lib/reservations/util.payment-status";
import { reservationAnalyticsActions } from "@/lib/product-analytics/analytics-events";
import {
  captureReservationActionFailed,
  captureReservationActionStarted,
} from "@/lib/product-analytics/reservation-analytics-client";

import { DepositAttemptDialog } from "./deposit-attempt-dialog";
import { DepositAuthorizationLinkDialog } from "./deposit-authorization-link-dialog";
import { ManualPaymentRefundDialog } from "./manual-payment-refund-dialog";
import { PendingStripeRefundsWatcher } from "./pending-stripe-refunds-watcher";
import { StripePaymentRowActions } from "./stripe-payment-row-actions";
import { StripeRefundDialog } from "./stripe-refund-dialog";
import { RequestPaymentModal } from "./request-payment-modal";
import { useReservationMoney } from "./use-reservation-money";
import {
  getRemainingRefundableAmount,
  isManualPaymentMethod,
  isManualPaymentRefundEligible,
} from "./util.payment-refunds";
import { depositAuthorizationRequestOf } from "./util.deposit-authorization-request";
import { onlineRentalTile, paymentHistoryRows } from "./util.payment-history";
import {
  type ReservationPayment,
  type StripePaymentDispute,
  type StripeRefundOperation,
  type StripeAccountsAccess,
  cardBrandLabel,
  isLegacyStripePayment,
  opensInStripe,
  stripePaymentAccountOf,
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
  "errors.reservationArchived",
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
  /** What the member may do with a payment taken online, and the store's Stripe accounts. */
  stripeAccess: StripeAccountsAccess & {
    /** Refund it: the right a refund given by hand needs (`write`). */
    canRefund: boolean;
    /** Open the store's Stripe dashboard, and move it to its own account (`manage_settings`). */
    canOpenStripe: boolean;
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
  paymentModalOpen: boolean;
  onPaymentModalOpenChange: (open: boolean) => void;
}

const METHOD_ICONS: Record<string, React.ReactNode> = {
  cash: <Banknote className="h-3.5 w-3.5" />,
  card: <CreditCard className="h-3.5 w-3.5" />,
  transfer: <Building2 className="h-3.5 w-3.5" />,
  check: <Receipt className="h-3.5 w-3.5" />,
  stripe: <CreditCard className="h-3.5 w-3.5 text-[#635BFF]" />,
  other: <Wallet className="h-3.5 w-3.5" />,
};

const VISIBLE_HISTORY_COUNT = 3;

/**
 * The online tile by what it tells: money received (+), a refund made (-, the sign the
 * history gives a refund), one issued at Stripe whose settlement Louez does not know, one
 * Stripe is still processing, or one it failed (struck).
 */
/** A payment Stripe counts as refunded in full, by what Louez knows of its refunds. */
const REFUNDED_PAYMENT_LABEL = {
  done: "payment.statusRefunded",
  issued: "payment.refundIssued",
} as const;

const ONLINE_TILE = {
  received: {
    label: "onlinePayment.received",
    sign: "+",
    box: "border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20",
    amount: "text-emerald-700 dark:text-emerald-400",
  },
  done: {
    label: "payment.refundBadge",
    sign: "-",
    box: "border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20",
    amount: "text-emerald-700 dark:text-emerald-400",
  },
  issued: {
    label: "payment.refundIssued",
    sign: "-",
    box: "border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20",
    amount: "text-blue-700 dark:text-blue-400",
  },
  processing: {
    label: "payment.refundProcessing",
    sign: "-",
    box: "border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20",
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
  paymentModalOpen,
  onPaymentModalOpenChange: setPaymentModalOpen,
  readOnly = false,
}: UnifiedPaymentSectionProps) {
  const t = useTranslations("dashboard.reservations");
  const { intl: formatLocale, dateFns: dateLocale } = useFormatLocale();
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const tMigration = useTranslations("dashboard.stripeAccountMigration");
  const timezone = useStoreTimezone();
  const currencySymbol = getCurrencySymbol(currency);
  // Every amount the section and its dialogs show, as the items card writes them.
  const money = useReservationMoney(currency);
  // The amount inputs take the currency's decimals: whole units in yen.
  const amountStep = currencyMinorDigits(currency) === 0 ? "1" : "0.01";
  const amountPlaceholder = currencyMinorDigits(currency) === 0 ? "0" : "0.00";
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
  // The link a refused hold made for the customer, shown when no email took it to them.
  const [authorizationUrl, setAuthorizationUrl] = useState<string | null>(null);
  const [requestPaymentModalOpen, setRequestPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodInfo | null>(null);

  // Form state
  const [paymentType, setPaymentType] = useState<PaymentType>("rental");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethodType, setPaymentMethodType] = useState<PaymentMethod>(defaultPaymentMethod);
  const [paymentNotes, setPaymentNotes] = useState("");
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

  // The deposit received by hand, by the shared refund rule, as the cancellation preview reads it.
  const { collected: depositCollected } = getDepositTotals(payments);
  // The deposit still held, received by hand or captured from a card hold (`depositBalance`):
  // what a return takes at most, and what the return dialog counts.
  const depositHeld = depositBalance(payments, currency);
  const depositToReturn = depositHeld.returnable / 100;
  // Money taken for the deposit, by hand or by capturing a card hold: what can be given back.
  const depositTaken = depositHeld.collected > 0;

  // In the reservation's currency, as the deposit is counted: a damage in another counts for nothing.
  const damagesPaid = getSettledPaymentAmount(payments, "damage", currency);

  const rentalRemaining = getRentalRemaining({ totalAmount }, rentalPaid, currency);
  const depositRemaining = Math.max(0, deposit - depositCollected);
  const rentalProgress = rental > 0 ? Math.min(100, (rentalPaid / rental) * 100) : 100;

  const isRentalFullyPaid = rentalRemaining === 0;
  const isDepositFullyCollected = depositRemaining === 0;
  const isDepositFullyReturned = depositToReturn <= 0 && depositTaken;

  const isReservationFinished = ["completed", "cancelled", "rejected"].includes(status);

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
      // Money on its way in: a refund still pending at Stripe is no checkout.
      isPaymentReceipt(p) &&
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
  const visiblePayments = historyExpanded
    ? historyPayments
    : historyPayments.slice(0, VISIBLE_HISTORY_COUNT);
  const hasMorePayments = historyPayments.length > VISIBLE_HISTORY_COUNT;

  const resetForm = () => {
    setPaymentAmount("");
    setPaymentMethodType("cash");
    setPaymentNotes("");
  };

  // Payment handlers
  const handleRecordPayment = async () => {
    // As typed, normalised as the action does it: the write judges this text.
    const amount = typedAmount(paymentAmount) ?? "";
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
      setPaymentModalOpen(false);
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
    const amount = typedAmount(paymentAmount) ?? "";
    const verdict = depositReturnAmount(amount, currency, depositHeld.returnable);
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
      setDepositReturnModalOpen(false);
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
    const amount = typedAmount(paymentAmount) ?? "";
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
      setDamageModalOpen(false);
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
      // The card could not be held on the account it was saved on: the customer was
      // asked to authorize the deposit again, by email, or by the link the store sends.
      const request = depositAuthorizationRequestOf(error);
      if (request?.fallbackLinkSent) {
        toastManager.add({ title: t("deposit.authorizationLink.emailed"), type: "info" });
        return;
      }
      if (request) {
        setAuthorizationUrl(request.authorizationUrl);
        return;
      }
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
    const amount = typedAmount(captureAmount) ?? "";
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
    setPaymentAmount(suggestedAmount?.toFixed(2) || "");
    setPaymentModalOpen(true);
  };

  const suggestedReturnAmount = Math.max(0, depositToReturn - damagesPaid);

  const openDepositReturnModal = () => {
    setPaymentAmount(suggestedReturnAmount.toFixed(2));
    setDepositReturnModalOpen(true);
  };

  const getTypeLabel = (type: string) => t(`payment.types.${paymentTypeKey(type)}`);

  // Global payment status
  const isFullyPaid = isRentalFullyPaid && (deposit === 0 || isDepositFullyCollected);
  const hasDepositToReturn = deposit > 0 && depositToReturn > 0 && !isDepositFullyReturned;

  return (
    <TooltipProvider>
      {/* `#payment`: where "needs a look" opens a money item (dashboard/inbox). */}
      <Card id="payment" className="scroll-mt-20">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <CreditCard className="h-4 w-4" />
              {t("payment.title")}
            </CardTitle>
            {!readOnly && isFullyPaid && !hasDepositToReturn ? (
              <Badge variant="success" className="">
                <CheckSolidIcon className="h-3 w-3 mr-1" />
                {t("payment.allPaidBadge")}
              </Badge>
            ) : hasDepositToReturn ? (
              <Badge variant="progress" className="">
                <ArrowDownLeftSolidIcon className="h-3 w-3 mr-1" />
                {t("payment.depositToReturnBadge")}
              </Badge>
            ) : (
              <Badge variant="pending" className="">
                <ReviewSolidIcon className="h-3 w-3 mr-1" />
                {t("payment.pendingBadge")}
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Stripe Payment Pending */}
          {stripePendingPayment && !onlineTile && (
            <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20">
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
            <div className={cn("p-3 rounded-lg border", ONLINE_TILE[onlineTileState].box)}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50">
                    <Wifi className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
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

          {/* Rental Payment Row */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">{t("payment.rental")}</span>
              <span className="text-sm text-muted-foreground">
                {money(rentalPaid)} / {money(rental)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Progress
                value={rentalProgress}
                className={cn(
                  "h-2 flex-1",
                  isRentalFullyPaid ? "[&>div]:bg-emerald-500" : "[&>div]:bg-amber-500",
                )}
              />
              {isRentalFullyPaid ? (
                <Badge variant="success" className="text-xs px-2">
                  <CheckSolidIcon className="h-3 w-3 mr-1" />
                  {t("payment.paid")}
                </Badge>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Badge variant="failed" className="font-mono text-xs">
                    -{money(rentalRemaining)}
                  </Badge>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          disabled={readOnly}
                          size="icon"
                          variant="outline"
                          className="h-7 w-7"
                          aria-label={t("payment.recordRental")}
                          onClick={() => openPaymentModal("rental", rentalRemaining)}
                        />
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </TooltipTrigger>
                    <TooltipContent>{t("payment.recordRental")}</TooltipContent>
                  </Tooltip>
                </div>
              )}
            </div>
          </div>

          {/* Deposit Section */}
          {deposit > 0 && (
            <div data-reservation-deposit className="space-y-3 pt-3 border-t">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium">{t("payment.deposit")}</span>
                </div>
                <span className="text-sm font-medium">{money(deposit)}</span>
              </div>

              {/* Deposit Collection Status */}
              <div className="flex items-center justify-between p-2.5 rounded-lg bg-muted/50">
                <div className="flex items-center gap-2">
                  <div
                    className={cn(
                      "w-2 h-2 rounded-full",
                      isDepositFullyCollected ? "bg-emerald-500" : "bg-red-500",
                    )}
                  />
                  <span className="text-sm text-muted-foreground">
                    {isDepositFullyCollected
                      ? `${t("payment.collected")}: ${money(depositCollected)}`
                      : `${t("payment.toCollect")}: ${money(depositRemaining)}`}
                  </span>
                </div>
                {!isDepositFullyCollected && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          disabled={readOnly}
                          size="icon"
                          variant="outline"
                          className="h-7 w-7"
                          aria-label={t("payment.recordDeposit")}
                          onClick={() => openPaymentModal("deposit", depositRemaining)}
                        />
                      }
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </TooltipTrigger>
                    <TooltipContent>{t("payment.recordDeposit")}</TooltipContent>
                  </Tooltip>
                )}
              </div>

              {/* Deposit Return Status */}
              {depositTaken && (
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-muted/50">
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        "w-2 h-2 rounded-full",
                        isDepositFullyReturned ? "bg-gray-400" : "bg-blue-500",
                      )}
                    />
                    <span className="text-sm text-muted-foreground">
                      {isDepositFullyReturned
                        ? t("payment.fullyReturned")
                        : `${t("payment.toReturn")}: ${money(depositToReturn)}`}
                    </span>
                  </div>
                  {depositToReturn > 0 && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            disabled={readOnly}
                            size="icon"
                            variant="outline"
                            className="h-7 w-7"
                            aria-label={t("payment.returnDeposit")}
                            onClick={openDepositReturnModal}
                          />
                        }
                      >
                        <ArrowDownLeft className="h-3.5 w-3.5" />
                      </TooltipTrigger>
                      <TooltipContent>{t("payment.returnDeposit")}</TooltipContent>
                    </Tooltip>
                  )}
                </div>
              )}

              {/* Empreinte Bancaire (Authorization) */}
              {(depositStatusVal === "card_saved" || depositStatusVal === "authorized") && (
                <div
                  className={cn(
                    "p-3 rounded-lg border",
                    depositStatusVal === "authorized" && !authorizationExpired
                      ? "border-amber-200 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/20"
                      : depositStatusVal === "authorized" && authorizationExpired
                        ? "border-red-200 bg-red-50/50 dark:border-red-800 dark:bg-red-950/20"
                        : "border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/20",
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
                        <Progress value={getAuthorizationProgress()} className="h-1" />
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
                            setCaptureAmount(deposit.toFixed(2));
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
                <div className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900">
                  <Check className="h-4 w-4 text-emerald-500" />
                  <span className="text-sm text-emerald-700 dark:text-emerald-400">
                    {t("deposit.releasedDescription")}
                  </span>
                </div>
              )}

              {depositStatusVal === "captured" && (
                <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900">
                  <Banknote className="h-4 w-4 text-red-500" />
                  <span className="text-sm text-red-700 dark:text-red-400">
                    {t("deposit.capturedDescription")}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Damages row if any */}
          {damagesPaid > 0 && (
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-red-500" />
                <span className="text-sm font-medium text-red-700 dark:text-red-400">
                  {t("payment.damages")}
                </span>
              </div>
              <Badge variant="failed" className="font-mono">
                +{money(damagesPaid)}
              </Badge>
            </div>
          )}

          {/* Damage button for finished reservations */}
          {isReservationFinished && depositToReturn > 0 && (
            <Button
              disabled={readOnly}
              variant="destructive"
              className="w-full text-xs"
              onClick={() => setDamageModalOpen(true)}
            >
              <AlertCircle className="h-3.5 w-3.5 mr-1.5" />
              {t("payment.recordDamage")}
            </Button>
          )}

          {/* Request Payment Button */}
          {stripeConfigured &&
            (rentalRemaining >= 0.5 ||
              (deposit > 0 &&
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

          {/* Payment History with Fade Effect */}
          {historyPayments.length > 0 && (
            <div className="pt-3 border-t">
              <button
                onClick={() => setHistoryExpanded(!historyExpanded)}
                className="flex items-center justify-between w-full text-xs text-muted-foreground hover:text-foreground transition-colors mb-2"
              >
                <span>
                  {t("payment.history")} ({historyPayments.length})
                </span>
                {historyExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              <div className="relative">
                <div className="space-y-1.5">
                  {visiblePayments.map((payment, index) => {
                    const reading = readRow(payment);
                    const refundState = reading.kind === "refund" ? reading.state : null;
                    const refundFailure = stripeRefundFailureOf(payment, refunds);
                    const stripeAccount = stripePaymentAccountOf(payment, stripeAccess);
                    return (
                      <div
                        key={payment.id}
                        className={cn(
                          "group/row flex items-center justify-between p-2 rounded-lg border bg-card text-xs transition-opacity",
                          payment.method === "stripe" && "border-l-2 border-l-[#635BFF]",
                          !historyExpanded &&
                            index === VISIBLE_HISTORY_COUNT - 1 &&
                            hasMorePayments &&
                            "opacity-50",
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <div
                            className={cn(
                              "flex items-center justify-center w-6 h-6 rounded-full",
                              payment.method === "stripe" ? "bg-[#635BFF]/10" : "bg-muted",
                            )}
                          >
                            {METHOD_ICONS[payment.method]}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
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
                              {/* Taken on the account the store left for its own: refunded from it. */}
                              {stripeAccount.legacy && (
                                <Badge variant="tertiary" className="h-4 px-1 text-[9px] border-0">
                                  {tMigration("legacy.badge")}
                                </Badge>
                              )}
                            </div>
                            <p className="text-[10px] text-muted-foreground">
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
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              "font-mono font-medium",
                              refundState === "done" && "text-emerald-600 dark:text-emerald-400",
                              (refundState === "processing" || refundState === "issued") &&
                                "text-muted-foreground",
                              payment.type === "damage" && "text-red-600 dark:text-red-400",
                              payment.type === "deposit_capture" &&
                                "text-red-600 dark:text-red-400",
                              payment.type === "adjustment" &&
                                parseFloat(payment.amount) < 0 &&
                                "text-red-600 dark:text-red-400",
                              payment.type === "adjustment" &&
                                parseFloat(payment.amount) > 0 &&
                                "text-emerald-600 dark:text-emerald-400",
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
                          {payment.method === "stripe" && (
                            <StripePaymentRowActions
                              paymentId={payment.id}
                              refund={stripeRefundAvailability(payment, {
                                payments,
                                refunds,
                                disputes,
                                canRefund: stripeAccess.canRefund,
                              })}
                              opensInStripe={opensInStripe(payment) && !stripeAccount.shared}
                              canOpenStripe={stripeAccess.canOpenStripe}
                              dashboardKind={stripeAccount.dashboardKind}
                              legacyAccount={stripeAccount.legacy}
                              readOnly={readOnly}
                              onRefund={() => setOnlinePaymentToRefund(payment.id)}
                            />
                          )}
                          {isManualPaymentRefundEligible(payment, payments) && (
                            <Button
                              disabled={readOnly}
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-xs"
                              onClick={() => setPaymentToRefund(payment)}
                            >
                              {t("payment.refundAction")}
                            </Button>
                          )}
                          {payment.method !== "stripe" && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    disabled={readOnly}
                                    size="icon"
                                    variant="ghost"
                                    className="h-6 w-6 text-muted-foreground hover:text-destructive"
                                    aria-label={tCommon("delete")}
                                    onClick={() => {
                                      setPaymentToDelete(payment);
                                      setDeleteDialogOpen(true);
                                    }}
                                  />
                                }
                              >
                                <Trash2 className="h-3 w-3" />
                              </TooltipTrigger>
                              <TooltipContent>{tCommon("delete")}</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Fade overlay when collapsed and has more */}
                {!historyExpanded && hasMorePayments && (
                  <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-card to-transparent pointer-events-none" />
                )}
              </div>

              {hasMorePayments && !historyExpanded && (
                <Button
                  variant="ghost"
                  className="w-full mt-2 text-xs"
                  onClick={() => setHistoryExpanded(true)}
                >
                  {t("payment.showAll", { count: historyPayments.length })}
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Niveau-B referral nudge at the satisfaction moment (reservation fully paid). */}
      {!readOnly && isFullyPaid && !hasDepositToReturn ? <ReferralNudge className="mt-4" /> : null}

      {/* Record Payment Modal */}
      <Dialog open={paymentModalOpen} onOpenChange={setPaymentModalOpen}>
        <DialogPopup className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("payment.recordPayment")}</DialogTitle>
            <DialogDescription>
              {paymentType === "rental"
                ? t("payment.recordRentalDescription")
                : paymentType === "adjustment"
                  ? t("payment.recordAdjustmentDescription")
                  : t("payment.recordDepositDescription")}
            </DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>{t("payment.type")}</Label>
                <Select
                  value={paymentType}
                  onValueChange={(v) => {
                    if (v !== null) setPaymentType(v as PaymentType);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue>
                      {paymentTypeOptions.find((o) => o.value === paymentType)?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {paymentTypeOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value} label={option.label}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>{t("payment.amount")}</Label>
                <div className="relative">
                  <Input
                    type="number"
                    step={amountStep}
                    min={paymentType === "adjustment" ? undefined : "0"}
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    placeholder={
                      paymentType === "adjustment" ? `-${amountPlaceholder}` : amountPlaceholder
                    }
                    className="pr-8"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                    {currencySymbol}
                  </span>
                </div>
                {paymentType === "adjustment" ? (
                  <p className="text-xs text-muted-foreground">{t("payment.adjustmentHint")}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {paymentType === "rental"
                      ? t("payment.rentalRemaining", {
                          formattedAmount: money(rentalRemaining),
                        })
                      : t("payment.depositRemaining", {
                          formattedAmount: money(depositRemaining),
                        })}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label>{t("payment.method")}</Label>
                <Select
                  value={paymentMethodType}
                  onValueChange={(v) => {
                    if (v !== null) setPaymentMethodType(v as PaymentMethod);
                  }}
                >
                  <SelectTrigger>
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
                  placeholder={t("payment.notesPlaceholder")}
                  rows={2}
                  className="resize-none"
                />
              </div>
            </div>
          </DialogPanel>

          <DialogFooter className="sm:justify-between">
            <Button
              disabled={readOnly}
              variant="outline"
              onClick={() => setPaymentModalOpen(false)}
            >
              {tCommon("cancel")}
            </Button>
            <Button disabled={readOnly} onClick={handleRecordPayment} isPending={isLoading}>
              {t("payment.record")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Return Deposit Modal */}
      <Dialog open={depositReturnModalOpen} onOpenChange={setDepositReturnModalOpen}>
        <DialogPopup className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("payment.returnDeposit")}</DialogTitle>
            <DialogDescription>{t("payment.returnDepositDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-muted space-y-2 text-sm">
                <div className="flex justify-between">
                  <span>{t("payment.depositCollected")}</span>
                  <span className="font-medium">{money(depositHeld.collected / 100)}</span>
                </div>
                {depositHeld.returned > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("payment.alreadyReturned")}</span>
                    <span>-{money(depositHeld.returned / 100)}</span>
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
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {money(suggestedReturnAmount)}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label>{t("payment.amountToReturn")}</Label>
                <div className="relative">
                  <Input
                    type="number"
                    step={amountStep}
                    min="0"
                    max={depositToReturn}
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
                  <SelectTrigger>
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

          <DialogFooter>
            <Button
              disabled={readOnly}
              variant="outline"
              onClick={() => setDepositReturnModalOpen(false)}
            >
              {tCommon("cancel")}
            </Button>
            <Button disabled={readOnly} onClick={handleReturnDeposit} isPending={isLoading}>
              {t("payment.return")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Record Damage Modal */}
      <Dialog open={damageModalOpen} onOpenChange={setDamageModalOpen}>
        <DialogPopup className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("payment.recordDamage")}</DialogTitle>
            <DialogDescription>{t("payment.recordDamageDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>{t("payment.damageAmount")}</Label>
                <div className="relative">
                  <Input
                    type="number"
                    step={amountStep}
                    min="0"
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
                  <SelectTrigger>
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

          <DialogFooter>
            <Button disabled={readOnly} variant="outline" onClick={() => setDamageModalOpen(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              disabled={readOnly}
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
          onClose={() => setPaymentToRefund(null)}
        />
      )}

      {onlinePaymentToRefund && (
        <StripeRefundDialog
          paymentId={onlinePaymentToRefund}
          reservationId={reservationId}
          reservationStatus={status}
          customerName={`${customer.firstName} ${customer.lastName}`.trim()}
          // The move to the store's own account answers a refund on its active account
          // only: one taken on an account it left already is refunded from that one.
          canMoveStripeAccount={
            stripeAccess.canOpenStripe &&
            !isLegacyStripePayment(
              payments.find((payment) => payment.id === onlinePaymentToRefund)?.stripeAccountId ??
                null,
              stripeAccess.activeStripeAccountId,
            )
          }
          onClose={() => setOnlinePaymentToRefund(null)}
        />
      )}

      <PendingStripeRefundsWatcher
        reservationId={reservationId}
        refunds={refunds}
        enabled={!readOnly}
      />

      {/* Delete Payment Confirmation */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("payment.deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("payment.deleteConfirmDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button disabled={readOnly} variant="outline" />}>
              {tCommon("cancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button disabled={readOnly} variant="destructive" />}
              onClick={handleDeletePayment}
            >
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {tCommon("delete")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Capture Deposit Modal */}
      <Dialog open={captureModalOpen} onOpenChange={setCaptureModalOpen}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-red-500" />
              {t("deposit.captureTitle")}
            </DialogTitle>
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
                    type="number"
                    step={amountStep}
                    min={amountStep}
                    max={deposit}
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

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setCaptureModalOpen(false)}
              disabled={readOnly || isLoading}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              disabled={readOnly}
              variant="destructive"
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
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-500" />
              {t("deposit.releaseTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("deposit.releaseDescription", {
                amount: money(deposit),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button disabled={readOnly} variant="outline" />}
              disabled={isLoading}
            >
              {tCommon("cancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={
                <Button
                  disabled={readOnly}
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

      <DepositAuthorizationLinkDialog
        authorizationUrl={authorizationUrl}
        onClose={() => setAuthorizationUrl(null)}
      />
    </TooltipProvider>
  );
}

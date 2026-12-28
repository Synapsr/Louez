"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState, useEffect, useEffectEvent, useRef } from "react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CreditCard,
  Plus,
  Check,
  AlertCircle,
  ArrowDownLeft,
  Trash2,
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
import { formatDistanceToNow } from "date-fns";

import type { LateFee, LateFeeRequestInput } from "@louez/api/contracts/late-fees";
import { Alert, Button, Spinner } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { Badge } from "@louez/ui";
import { Card, CardContent } from "@louez/ui";
import {
  Sheet,
  SheetClose,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
} from "@louez/ui";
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
import { Progress } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { Kbd } from "@louez/ui/components/kbd";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import {
  cn,
  currencyMinorDigits,
  depositHoldRowKind,
  getCurrencySymbol,
  getKeptForDamages,
  getLateFeesKeptFromDeposit,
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
import { orpc } from "@/lib/orpc/react";
import { apiErrorText } from "@/lib/orpc/errors";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { paymentRefusalKey } from "@/lib/reservations/util.payment-refusal";
import { typedAmount } from "@/lib/reservations/util.typed-amount";
import {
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
  captureReservationActionSucceeded,
  reservationActionErrorCode,
} from "@/lib/product-analytics/reservation-analytics-client";

import { BlockedMenuItem } from "./blocked-menu-item";
import { DepositAttemptDialog } from "./deposit-attempt-dialog";
import { DepositAuthorizationLinkDialog } from "./deposit-authorization-link-dialog";
import { LateFeeDialog } from "./late-fee-dialog";
import { LateFeeLedgerBlock } from "./late-fee-ledger-block";
import { ManualPaymentRefundDialog } from "./manual-payment-refund-dialog";
import { PaymentStatusBadge } from "./payment-status-badge";
import { PaymentTotalRow } from "./payment-total-row";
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
import { captureAmounts } from "./util.deposit-capture";
import { formatAmountInput, parseAmountInput } from "./util.payment-amount-input";
import { lateFeeStanding } from "./util.return-late-fee";
import {
  getRemainingRefundableAmount,
  isManualPaymentMethod,
  isManualPaymentRefundEligible,
  paymentDeletionBlock,
} from "./util.payment-refunds";
import {
  depositAuthorizationRequestOf,
  depositHoldStripeCauseOf,
} from "./util.deposit-authorization-request";
import { onlineRentalTile, paymentHistoryRows, paymentHistoryType } from "./util.payment-history";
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
  "errors.testReservationRefused",
  "errors.noStripeAccount",
  "errors.reservationNotFound",
]);

interface PaymentMethodInfo {
  id: string;
  brand: string | null;
  last4: string | null;
  expMonth: number | null;
  expYear: number | null;
}

type PaymentType = "rental" | "deposit" | "deposit_return" | "damage" | "adjustment" | "late_fee";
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
  /** Its late fees (`reservation.lateFee`), owed apart from the rental. */
  lateFee?: LateFee | null;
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
  /** "Enregistrer un paiement", opened by the page; the section keeps its own state without them. */
  paymentModalOpen?: boolean;
  onPaymentModalOpenChange?: (open: boolean) => void;
  /** A money dialog the page asks for (util.payment-action.ts); each new `key` opens it. */
  paymentAction?: PaymentActionRequest | null;
  /** How the requested dialog closed. */
  onPaymentActionClosed?: (outcome: PaymentActionOutcome) => void;
  /**
   * The reservation page's payments live in a panel it opens (`ledgerOpen`) from
   * the counter's money; the dialogs stay mounted while it is closed.
   */
  ledgerOpen?: boolean;
  onLedgerOpenChange?: (open: boolean, focus?: PaymentLedgerFocus) => void;
  /** Where the panel opens: the payments, the deposit or the late fees. */
  ledgerFocus?: PaymentLedgerFocus | null;
  /** Above the payments in the panel (the deposit's return deadline). */
  ledgerTop?: ReactNode;
  /** The page's key for "Record a payment" (P), shown on the panel's button. */
  recordShortcut?: string;
  /**
   * Follows a refund Stripe has not settled until it lands, even for a member
   * who may not write (only the landing demos turn it off). Defaults to `!readOnly`.
   */
  watchPendingRefunds?: boolean;
}

/** The part of the payments panel the page opens it on. */
export type PaymentLedgerFocus = "payments" | "deposit" | "lateFee";

/** Each part's place in the panel, but the payments': their history, unfolded. */
const LEDGER_FOCUS_ID = {
  deposit: "payment-deposit",
  lateFee: "payment-late-fee",
} as const satisfies Partial<Record<PaymentLedgerFocus, string>>;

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
 * Stripe is still processing, or one it failed (struck). One line, its icon of the
 * line's hue: green for money that arrived or came back, neutral while unsettled or failed.
 */
const ONLINE_TILE = {
  received: {
    label: "onlinePayment.received",
    sign: "+",
    tone: "success",
    amount: "text-success",
  },
  done: {
    label: "payment.refundBadge",
    sign: "-",
    tone: "success",
    amount: "text-success",
  },
  issued: {
    label: "payment.refundIssued",
    sign: "-",
    tone: "neutral",
    amount: "text-foreground",
  },
  processing: {
    label: "payment.refundProcessing",
    sign: "-",
    tone: "neutral",
    amount: "text-foreground",
  },
  failed: {
    label: "payment.refundBadge",
    sign: "",
    tone: "neutral",
    amount: "text-muted-foreground line-through",
  },
} as const;

export function UnifiedPaymentSection({
  reservationId,
  reservationNumber,
  depositAmount,
  totalAmount,
  lateFee = null,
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
  ledgerOpen = false,
  onLedgerOpenChange,
  ledgerFocus = null,
  ledgerTop,
  recordShortcut,
  watchPendingRefunds,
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
  // The link a refused hold made for the customer, shown when no email took it to them.
  const [authorizationUrl, setAuthorizationUrl] = useState<string | null>(null);
  const [requestPaymentModalOpen, setRequestPaymentModalOpen] = useState(false);
  // What the payment link opens on: the deposit when the counter asks for it.
  const [requestPaymentType, setRequestPaymentType] = useState<"deposit" | "late_fee" | null>(null);
  // The late fees corrected or cancelled.
  const [lateFeeDialog, setLateFeeDialog] = useState<"edit" | "waive" | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodInfo | null>(null);

  // Form state
  const [paymentType, setPaymentType] = useState<PaymentType>("rental");
  // A late fee kept from the deposit held, rather than received.
  const [fromDeposit, setFromDeposit] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethodType, setPaymentMethodType] = useState<PaymentMethod>(defaultPaymentMethod);
  const [paymentNotes, setPaymentNotes] = useState("");
  const paymentAmountRef = useRef<HTMLInputElement>(null);
  const [captureAmount, setCaptureAmount] = useState("");
  // The late fees taken with the hold: one capture, two amounts.
  const [captureLateFee, setCaptureLateFee] = useState("");
  const [captureReason, setCaptureReason] = useState("");

  const lateFees = lateFeeStanding(lateFee);
  const lateFeeDue = lateFees?.due ?? 0;

  // Option arrays for selects
  const paymentTypeOptions = [
    { value: "rental", label: t("payment.types.rental") },
    { value: "deposit", label: t("payment.types.deposit") },
    { value: "adjustment", label: t("payment.types.adjustment") },
    ...(lateFeeDue > 0 ? [{ value: "late_fee", label: t("payment.types.lateFee") }] : []),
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
  // What was given back of it, by hand or through Stripe.
  const depositReturned = depositHeld.returned / 100;
  // Money taken for the deposit, by hand or by capturing a card hold: what can be given back.
  const depositTaken = depositHeld.collected > 0;

  // In the reservation's currency, as the deposit is counted: a damage in another counts for nothing.
  const damagesPaid = getSettledPaymentAmount(payments, "damage", currency);
  // What the deposit loses to them: those, or the part of a capture kept for them.
  const damagesKept = getKeptForDamages(payments, currency);
  // The late fees kept from it: no longer the customer's to get back.
  const lateFeesKept = getLateFeesKeptFromDeposit(payments, currency);
  // What can still be given back, damages or not: the server allows a return up to the
  // deposit held, so a part can go back even once damages are declared (as in prod).
  const depositReturnable = Math.max(
    0,
    (depositHeld.returnable - Math.round(lateFeesKept * 100)) / 100,
  );
  // What "Restituer la caution" suggests: the deposit held, less the damages declared.
  const depositToReturn = Math.max(0, depositReturnable - damagesKept);

  const rentalRemaining = getRentalRemaining({ totalAmount }, rentalPaid, currency);
  const depositRemaining = Math.max(0, deposit - depositCollected);

  const isRentalFullyPaid = rentalRemaining === 0;
  const isDepositFullyCollected = depositRemaining === 0;

  // Authorization expiration
  const authorizationExpired = depositAuthorizationExpiresAt
    ? new Date(depositAuthorizationExpiresAt) < new Date()
    : false;

  // Money is owed on a confirmed, ongoing or completed reservation only: a request
  // or a quote owes nothing yet, a cancelled or refused one gives back what it
  // still holds (RG8). That only sets how the amounts read: money can be recorded
  // or asked for in every status, as in prod (an advance on a request, a fee on a
  // cancelled booking).
  const collectsMoney = isMoneyCollectedInStatus(status);
  const closedWithoutRental = isClosedWithoutRental(status);
  // The deposit is "to return" once the items are back or the rental is off.
  const depositDue = status === "completed" || closedWithoutRental;
  // The deposit can settle the late fees: on the card's hold, or from the money held.
  const lateFeeFromHold =
    depositStatusVal === "authorized" && !authorizationExpired ? Math.min(lateFeeDue, deposit) : 0;
  const lateFeeFromDeposit = Math.min(lateFeeDue, depositToReturn);
  const refundablePayments = payments.filter((payment) =>
    isManualPaymentRefundEligible(payment, payments),
  );
  // Taken online and refundable through Stripe: "Rembourser" offers them too.
  const refundableOnline = payments.filter(
    (payment) =>
      payment.method === "stripe" &&
      stripeRefundAvailability(payment, {
        payments,
        refunds,
        disputes,
        canRefund: stripeAccess.canRefund,
      }).state === "available",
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
      // Money on its way in: a refund still pending at Stripe is no checkout.
      isPaymentReceipt(p) &&
      new Date(p.createdAt).getTime() + CHECKOUT_SESSION_TTL_MS > Date.now(),
  );

  // What a link can ask for, as in prod, whatever the status: the rest of the
  // rental, and the deposit's card authorization while none is held or taken.
  const canAskRental = rentalRemaining >= 0.5;
  const canAskDeposit =
    deposit > 0 && depositStatusVal !== "authorized" && depositStatusVal !== "captured";

  // An authorization the store asked for, which Stripe has not confirmed: asking again
  // asks about that one, never for a second.
  const holdUnconfirmed = payments.some((payment) => depositHoldRowKind(payment) === "unconfirmed");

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

  const updateLateFeeMutation = useMutation(
    orpc.dashboard.reservations.updateLateFee.mutationOptions({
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

  // What the capture takes as typed: its total on the button, its reason asked when due.
  const typedCapture = captureAmounts({
    amount: captureAmount,
    lateFee: lateFeeDue > 0 ? captureLateFee : "",
    currency,
  });
  const captureNeedsReason = !typedCapture.ok || typedCapture.needsReason;

  const resetForm = () => {
    setPaymentAmount("");
    setPaymentMethodType("cash");
    setPaymentNotes("");
    setFromDeposit(false);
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

    const kept = paymentType === "late_fee" && fromDeposit;
    // No means of payment brings in a fee kept from the deposit.
    const method = kept ? "other" : paymentMethodType;
    const startedAt = captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.recordPayment,
      properties: { payment_type: paymentType, payment_method: method },
    });

    setIsLoading(true);
    try {
      const result = await recordPaymentMutation.mutateAsync({
        reservationId,
        payload: {
          type: paymentType,
          amount,
          method,
          ...(kept ? { fromDeposit: true } : {}),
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
        startedAt,
        error,
        properties: { payment_type: paymentType, payment_method: method },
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
    const verdict = depositReturnAmount(amount, currency, Math.round(depositReturnable * 100));
    if (!verdict.ok) {
      toastManager.add({ title: amountRefusal(verdict.refusal), type: "error" });
      return;
    }

    const startedAt = captureReservationActionStarted({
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
        startedAt,
        error,
        properties: { payment_method: paymentMethodType },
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

    const startedAt = captureReservationActionStarted({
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
        startedAt,
        error,
        properties: { payment_method: paymentMethodType },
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

    const startedAt = captureReservationActionStarted({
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
        startedAt,
        error,
      });
      toastManager.add({
        // Its own refusal: a late fee is kept from it, or it was invoiced meanwhile.
        title: apiErrorText(error, tErrors),
        type: "error",
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Deposit authorization handlers
  const handleCreateHold = async () => {
    const startedAt = captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.createDepositHold,
    });
    setIsLoading(true);
    try {
      await createHoldMutation.mutateAsync({ reservationId });
      toastManager.add({ title: t("deposit.holdCreated"), type: "success" });
    } catch (error) {
      // The card could not be held on the account it was saved on: the customer was
      // asked to authorize the deposit again, by email, or by the link the store sends.
      // Not a failure of the store's request: counted as its own outcome.
      const request = depositAuthorizationRequestOf(error);
      if (request) {
        captureReservationActionSucceeded({
          reservationId,
          reservationStatus: status,
          action: reservationAnalyticsActions.requestDepositAuthorization,
          startedAt,
          properties: {
            outcome: request.fallbackLinkSent
              ? "authorization_link_emailed"
              : "authorization_link_shown",
            hold_error_code: reservationActionErrorCode(error),
            ...depositHoldStripeCauseOf(error),
          },
        });
      } else {
        captureReservationActionFailed({
          reservationId,
          reservationStatus: status,
          action: reservationAnalyticsActions.createDepositHold,
          startedAt,
          error,
          properties: depositHoldStripeCauseOf(error),
        });
      }
      // A refusal changes what the page shows: the deposit failed, the customer
      // authorized it meanwhile, or Stripe has not confirmed the request yet.
      await invalidateReservationAll(queryClient, reservationId);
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
    const capture = typedCapture;
    if (!capture.ok) {
      const title =
        capture.refusal === "too_precise" || capture.refusal === "currency_unsupported"
          ? amountRefusal(capture.refusal)
          : t("deposit.invalidCaptureAmount");
      toastManager.add({ title, type: "error" });
      return;
    }
    const { amount, lateFeeAmount } = capture;

    if (currencyMinorOf(amount, currency) > currencyMinorOf(depositAmount || "0", currency)) {
      toastManager.add({ title: t("deposit.captureExceedsDeposit"), type: "error" });
      return;
    }
    if (lateFeeAmount && Number(lateFeeAmount) > lateFeeDue) {
      toastManager.add({ title: tErrors("lateFee.exceedsDue"), type: "error" });
      return;
    }

    // The late fees are their own reason: the rest of the capture says why.
    if (capture.needsReason && !captureReason.trim()) {
      toastManager.add({ title: t("deposit.reasonRequired"), type: "error" });
      return;
    }

    const startedAt = captureReservationActionStarted({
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
          ...(lateFeeAmount ? { lateFeeAmount } : {}),
          reason: captureReason,
        },
      });
      toastManager.add({ title: t("deposit.captured"), type: "success" });
      setCaptureModalOpen(false);
      setCaptureAmount("");
      setCaptureLateFee("");
      setCaptureReason("");
    } catch (error) {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action: reservationAnalyticsActions.captureDepositHold,
        startedAt,
        error,
      });
      toastManager.add({ title: tErrors(paymentRefusalKey(error) ?? "generic"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleRelease = async () => {
    const startedAt = captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.releaseDepositHold,
    });
    setIsLoading(true);
    try {
      await releaseHoldMutation.mutateAsync({ reservationId });
      toastManager.add({ title: t("deposit.released"), type: "success" });
      setReleaseDialogOpen(false);
    } catch (error) {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action: reservationAnalyticsActions.releaseDepositHold,
        startedAt,
        error,
      });
      toastManager.add({ title: tErrors(paymentRefusalKey(error) ?? "generic"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * The late fees after their return: a new amount, their cancellation, or the
   * amount only proposed. The page and the list read them again.
   */
  const handleUpdateLateFee = async (request: LateFeeRequestInput) => {
    try {
      await updateLateFeeMutation.mutateAsync({ id: reservationId, lateFee: request });
      toastManager.add({
        title: t("waive" in request ? "lateFee.waivedToast" : "lateFee.updatedToast"),
        type: "success",
      });
      setLateFeeDialog(null);
    } catch (error) {
      toastManager.add({ title: apiErrorText(error, tErrors), type: "error" });
    }
  };

  /** The capture of the hold: the late fees still owed first, then `other`. */
  const openCaptureModal = (lateFeeAmount: number, other: number) => {
    setCaptureLateFee(lateFeeAmount > 0 ? amountInput(lateFeeAmount) : "");
    setCaptureAmount(other > 0 ? amountInput(other) : "");
    setCaptureModalOpen(true);
  };
  const openFullCapture = () => openCaptureModal(lateFeeFromHold, deposit - lateFeeFromHold);

  const openPaymentModal = (
    type: PaymentType,
    suggestedAmount?: number,
    method?: PaymentMethod,
  ) => {
    setPaymentType(type);
    setPaymentAmount(suggestedAmount ? amountInput(suggestedAmount) : "");
    // A method only for this opening ("Cash €40"): the next one starts from the store's default.
    setPaymentMethodType(method ?? defaultPaymentMethod);
    setFromDeposit(false);
    setPaymentModalOpen(true);
  };
  const openKeepFromDeposit = () => {
    openPaymentModal("late_fee", lateFeeFromDeposit);
    setFromDeposit(true);
  };

  const openRequestPayment = (type: "deposit" | "late_fee" | null) => {
    setRequestPaymentType(type);
    setRequestPaymentModalOpen(true);
  };

  // The deposit held less the damages; once damages reach it, the field starts empty.
  const suggestedReturnAmount = depositToReturn;

  const openDepositReturnModal = (amount = suggestedReturnAmount) => {
    setPaymentAmount(amount > 0 ? amountInput(amount) : "");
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

  /**
   * "Rembourser": the one refundable payment's dialog (recorded by hand, or
   * taken online and refundable through Stripe), else the history to pick from.
   */
  const openRefund = () => {
    if (refundablePayments.length + refundableOnline.length === 1) {
      if (refundablePayments.length === 1) setPaymentToRefund(refundablePayments[0]);
      else setOnlinePaymentToRefund(refundableOnline[0].id);
      return true;
    }
    setHistoryExpanded(true);
    onLedgerOpenChange?.(true, "payments");
    return false;
  };

  // The panel opens on what the page asked for: the payments unfolded, or one of its parts.
  const ledgerFocusKey = ledgerOpen ? ledgerFocus : null;
  useEffect(() => {
    if (!ledgerFocusKey) return;
    if (ledgerFocusKey === "payments") setHistoryExpanded(true);
    const timer = window.setTimeout(() => {
      const target =
        ledgerFocusKey === "payments"
          ? historyRef.current
          : document.getElementById(LEDGER_FOCUS_ID[ledgerFocusKey]);
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [ledgerFocusKey]);

  const openRequestedAction = useEffectEvent((request: PaymentActionRequest) => {
    if (handledActionKeyRef.current === request.key) return;
    handledActionKeyRef.current = request.key;
    requestedActionRef.current = request.kind;
    switch (request.kind) {
      case "rental":
        openPaymentModal("rental", request.amount ?? rentalRemaining, request.method);
        return;
      case "deposit":
        openPaymentModal("deposit", request.amount ?? depositRemaining, request.method);
        return;
      // These close with no outcome to report.
      case "createHold":
        requestedActionRef.current = null;
        void handleCreateHold();
        return;
      case "releaseHold":
        requestedActionRef.current = null;
        setReleaseDialogOpen(true);
        return;
      case "captureHold":
        requestedActionRef.current = null;
        openFullCapture();
        return;
      case "requestPayment":
      case "requestDeposit":
        requestedActionRef.current = null;
        openRequestPayment(request.kind === "requestDeposit" ? "deposit" : null);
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

  const getTypeLabel = (payment: Payment) =>
    t(`payment.types.${paymentTypeKey(paymentHistoryType(payment, payments))}`);

  const recordButton = (kind: "rental" | "deposit", amount: number) => {
    const label = kind === "rental" ? t("payment.recordRental") : t("payment.recordDeposit");
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              disabled={readOnly}
              size="icon-xs"
              touch
              variant="outline"
              aria-label={label}
              data-attr={`reservation-detail.payment-record-${kind}`}
              onClick={() => openPaymentModal(kind, amount)}
            />
          }
        >
          <Plus className="size-3.5" />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    );
  };
  // In the panel, the money reads as the counter's: a list, top to bottom,
  // what is owed last, the deposit after the rental (Téo's totals rule).
  const rentalTotals = (
    <div className="min-w-0">
      <PaymentTotalRow label={t("counter.money.rentalTotal")} value={money(rental)} strong />
      <PaymentTotalRow
        label={t("payment.paid")}
        value={money(rentalPaid)}
        tone={rentalPaid > 0 ? "success" : "muted"}
      />
      <PaymentTotalRow
        label={t("counter.money.due")}
        value={money(rentalRemaining)}
        tone={isRentalFullyPaid || !collectsMoney ? "muted" : "warning"}
        action={isRentalFullyPaid ? undefined : recordButton("rental", rentalRemaining)}
      />
    </div>
  );
  const depositTotals = (
    <div className="min-w-0">
      <PaymentTotalRow label={t("payment.deposit")} value={money(deposit)} strong />
      <PaymentTotalRow
        label={t("payment.depositCollected")}
        value={money(depositCollected)}
        tone={depositCollected > 0 ? "success" : "muted"}
      />
      {!isDepositFullyCollected && (
        <PaymentTotalRow
          label={t("payment.toCollect")}
          value={money(depositRemaining)}
          tone={collectsMoney ? "warning" : "muted"}
          action={recordButton("deposit", depositRemaining)}
        />
      )}
    </div>
  );

  const card = (
    // `#payment`: where "needs a look" opens a money item (dashboard/inbox).
    <Card
      id="payment"
      className={cn(
        "scroll-mt-20",
        // In the panel, the card lies flat: the panel is its surface; its
        // buttons sit in rows, so they are rounded rectangles, never pills.
        "bg-transparent! shadow-none! corner-zero! [--card-padding:0px]",
        "**:data-[slot=button]:corner-s in-[.theme-lagon]:**:data-[slot=button]:corner-s",
      )}
    >
      <CardContent className="space-y-xl">
        {/* Stripe Payment Pending */}
        {stripePendingPayment && !onlineTile && (
          <div className="p-l corner-l bg-muted">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-m">
                <div className="p-s corner-full bg-background">
                  <Spinner className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-body-m font-medium">{t("onlinePayment.paymentInProgress")}</p>
                  <p className="text-body-s text-muted-foreground">
                    {t("onlinePayment.paymentInProgressDescription")}
                  </p>
                </div>
              </div>
              <span className="text-body-m font-heavy text-foreground">
                {money(stripePendingPayment.amount)}
              </span>
            </div>
          </div>
        )}

        {/* The rental's latest online money: received, or given back (in
              progress, failed). One line: what, when, how much. */}
        {onlineTile && (
          <div role="status" className="flex items-center gap-m text-body-m">
            <IconTile size="sm" shape="round" tone={ONLINE_TILE[onlineTileState].tone}>
              <Wifi aria-hidden className="size-3.5" />
            </IconTile>
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-s">
              <span className="font-medium">{t(ONLINE_TILE[onlineTileState].label)}</span>
              {onlineTileState === "failed" && (
                <Badge variant="expired" size="xs">
                  {t("payment.statusFailed")}
                </Badge>
              )}
              {onlineTile.payment.paidAt && (
                <span className="text-body-s text-muted-foreground">
                  {formatStoreDate(
                    new Date(onlineTile.payment.paidAt),
                    timezone,
                    "SHORT_DATE_AT_TIME",
                    formatLocale,
                  )}
                </span>
              )}
            </div>
            <span
              className={cn(
                "shrink-0 font-heavy tabular-nums",
                ONLINE_TILE[onlineTileState].amount,
              )}
            >
              {ONLINE_TILE[onlineTileState].sign}
              {money(onlineTile.payment.amount)}
            </span>
          </div>
        )}

        {/* Rental, then deposit, one under the other, a hairline between
              them; asking for the money closes the list, on the right. */}
        <div className="grid gap-xl">
          {/* Rental: its amount and state, then its gauge across the section
                (full once paid), its action at the end while owed. */}
          <div className="min-w-0 space-y-m">
            {rentalTotals}
            {/* Cancelled or refused: what the store still holds goes back */}
            {closedWithoutRental && rentalPaid > 0 && (
              <div
                className={cn(
                  "flex flex-wrap items-center justify-between gap-m",
                  "corner-l p-l",
                  "text-body-m",
                  "bg-muted",
                )}
              >
                <span>
                  {t("paymentBadge.toRefund")}
                  <span className="ml-m font-medium tabular-nums">{money(rentalPaid)}</span>
                </span>
                {refundablePayments.length + refundableOnline.length > 0 && (
                  <Button
                    disabled={readOnly}
                    size="sm"
                    touch
                    variant="outline"
                    onClick={() => openRefund()}
                  >
                    {t("payment.refundAction")}
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Late fees: owed apart from the rental, once a late return was recorded */}
          {lateFee && lateFees && (
            <LateFeeLedgerBlock
              lateFee={lateFee}
              standing={lateFees}
              currency={currency}
              readOnly={readOnly}
              onCapture={
                lateFeeFromHold > 0 ? () => openCaptureModal(lateFeeFromHold, 0) : undefined
              }
              onKeepFromDeposit={lateFeeFromDeposit > 0 ? openKeepFromDeposit : undefined}
              onRequestLink={
                stripeConfigured && lateFeeDue >= 0.5
                  ? () => openRequestPayment("late_fee")
                  : undefined
              }
              onRecord={() => openPaymentModal("late_fee", lateFeeDue)}
              onEdit={() => setLateFeeDialog("edit")}
              onWaive={() => setLateFeeDialog("waive")}
              onAddSuggested={() =>
                void handleUpdateLateFee({
                  amount: (lateFees.applied + lateFees.suggested).toFixed(2),
                })
              }
              isPending={updateLateFeeMutation.isPending}
            />
          )}

          {/* Deposit: collected out of due while owed; then held, then returned */}
          {deposit > 0 && (
            <div
              id="payment-deposit"
              className="@container min-w-0 scroll-mt-xl space-y-m pt-xl edge-t-s"
            >
              {depositTotals}

              {/* What left the deposit, and what is still to give back once due */}
              {((depositTaken && (depositReturned > 0 || damagesKept > 0 || lateFeesKept > 0)) ||
                (depositDue && depositToReturn > 0)) && (
                <div className="space-y-s corner-l bg-muted p-l text-body-m">
                  {depositTaken && damagesKept > 0 && (
                    <div className="flex justify-between gap-l">
                      <span className="text-muted-foreground">{t("payment.damagesDeducted")}</span>
                      <span className="tabular-nums">-{money(damagesKept)}</span>
                    </div>
                  )}
                  {lateFeesKept > 0 && (
                    <div className="flex justify-between gap-l">
                      <span className="text-muted-foreground">{t("payment.types.lateFee")}</span>
                      <span className="tabular-nums">-{money(lateFeesKept)}</span>
                    </div>
                  )}
                  {depositReturned > 0 && (
                    <div className="flex justify-between gap-l">
                      <span className="text-muted-foreground">
                        {t("payment.types.depositReturn")}
                      </span>
                      <span className="tabular-nums">-{money(depositReturned)}</span>
                    </div>
                  )}
                  {depositDue && depositToReturn > 0 && (
                    <div className="flex justify-between gap-l font-medium">
                      <span>{t("payment.amountToReturn")}</span>
                      <span className="tabular-nums">{money(depositToReturn)}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Giving it back: one full-width button in the deposit's block;
                    once the rental is over (completed, or called off with a deposit
                    still held), beside declaring damages. A part can still go back
                    once damages are declared, up to what is held (prod rule). */}
              {depositReturnable > 0 &&
                (depositDue ? (
                  <div className="flex flex-wrap justify-end gap-m">
                    <Button
                      disabled={readOnly}
                      size="sm"
                      touch
                      variant="outline"
                      onClick={() => openDamageModal()}
                    >
                      <AlertCircle data-slot="icon" />
                      {t("payment.recordDamage")}
                    </Button>
                    <Button
                      disabled={readOnly}
                      size="sm"
                      touch
                      variant="outline"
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
                    touch
                    className="w-full"
                    onClick={() => openDepositReturnModal()}
                  >
                    <ArrowDownLeft data-slot="icon" />
                    {t("payment.returnDeposit")}
                  </Button>
                ))}

              {/* Empreinte Bancaire (Authorization) */}
              {(depositStatusVal === "card_saved" || depositStatusVal === "authorized") && (
                <Alert
                  role="status"
                  // One column that may shrink: the buttons' row wraps rather
                  // than widening the grid past the card.
                  className="grid-cols-1"
                  variant={
                    depositStatusVal === "authorized" && !authorizationExpired
                      ? "warning"
                      : depositStatusVal === "authorized" && authorizationExpired
                        ? "error"
                        : "default"
                  }
                >
                  {/* One line: its state and card, its actions at the end. */}
                  <div className="flex flex-wrap items-center justify-between gap-x-l gap-y-m">
                    <div className="flex min-w-0 items-center gap-m">
                      <ShieldCheck
                        className={cn(
                          "h-4 w-4",
                          depositStatusVal === "authorized" && !authorizationExpired
                            ? "text-warning-ink"
                            : depositStatusVal === "authorized" && authorizationExpired
                              ? "text-destructive"
                              : "text-muted-foreground",
                        )}
                      />
                      <span className="text-body-m font-medium">
                        {depositStatusVal === "authorized"
                          ? t("deposit.status.authorized")
                          : t("deposit.status.cardSaved")}
                      </span>
                      {paymentMethod && (
                        <span className="text-body-s text-muted-foreground">
                          {paymentMethod.brand ? cardBrandLabel(paymentMethod.brand) : null} ****
                          {paymentMethod.last4}
                        </span>
                      )}
                    </div>
                    <div className="ms-auto flex flex-wrap justify-end gap-m">
                      {depositStatusVal === "card_saved" && (
                        <Button
                          size="sm"
                          disabled={readOnly}
                          onClick={handleCreateHold}
                          isPending={isLoading}
                        >
                          <ShieldCheck data-slot="icon" />
                          {t("deposit.createHold")}
                        </Button>
                      )}

                      {depositStatusVal === "authorized" && !authorizationExpired && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setReleaseDialogOpen(true)}
                            disabled={readOnly || isLoading}
                          >
                            <Check data-slot="icon" />
                            {t("deposit.release")}
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={openFullCapture}
                            disabled={readOnly || isLoading}
                          >
                            <Banknote data-slot="icon" />
                            {t("deposit.capture")}
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {depositStatusVal === "authorized" && depositAuthorizationExpiresAt && (
                    <div className="mt-m space-y-m">
                      <div className="flex items-center gap-m">
                        <Clock
                          className={cn(
                            "h-3.5 w-3.5",
                            authorizationExpired ? "text-destructive" : "text-warning-ink",
                          )}
                        />
                        <span
                          className={cn(
                            "text-body-s",
                            authorizationExpired ? "text-destructive" : "text-warning-ink",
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
                          size="xs"
                        />
                      )}
                    </div>
                  )}

                  {depositStatusVal === "card_saved" && holdUnconfirmed && (
                    <div className="mt-m space-y-m">
                      <p className="text-body-s text-warning-ink">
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
                </Alert>
              )}

              {/* Released or captured: one line, its icon, no box. */}
              {depositStatusVal === "released" && (
                <p
                  role="status"
                  className="flex items-center gap-s text-body-s text-muted-foreground"
                >
                  <Check aria-hidden className="size-3.5 shrink-0 text-success" />
                  {t("deposit.releasedDescription")}
                </p>
              )}

              {depositStatusVal === "captured" && (
                <p
                  role="status"
                  className="flex items-center gap-s text-body-s text-muted-foreground"
                >
                  <Banknote aria-hidden className="size-3.5 shrink-0 text-destructive" />
                  {t("deposit.capturedDescription")}
                </p>
              )}
            </div>
          )}

          {/* Asking the customer by link, in every status as in prod: the rest of
                the rental, and the deposit's card authorization while none is held. */}
          {stripeConfigured && (canAskRental || canAskDeposit) && (
            <div className="flex flex-wrap justify-end gap-m">
              {canAskDeposit && (
                <Button
                  disabled={readOnly}
                  variant="outline"
                  size="sm"
                  touch
                  data-attr="reservation-detail.payment-request-deposit"
                  onClick={() => openRequestPayment("deposit")}
                >
                  <ShieldCheck data-slot="icon" />
                  {t("counter.action.requestDeposit")}
                </Button>
              )}
              {canAskRental && (
                <Button
                  disabled={readOnly}
                  variant="outline"
                  size="sm"
                  touch
                  data-attr="reservation-detail.payment-request-payment"
                  onClick={() => openRequestPayment(null)}
                >
                  <Send data-slot="icon" />
                  {t("payment.requestPayment")}
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Damages with no deposit to take them from */}
        {damagesPaid > 0 && (deposit === 0 || depositCollected === 0) && (
          <div className="flex items-center justify-between gap-l pt-l edge-t-s text-body-m">
            <span className="font-medium">{t("payment.damages")}</span>
            <span className="tabular-nums">{money(damagesPaid)}</span>
          </div>
        )}

        {/* The payments one by one, folded: each with its own menu (refund,
              delete). Unfolded on demand, or by "Rembourser" picking one. */}
        {historyPayments.length > 0 && (
          <div className="pt-l edge-t-s">
            <button
              type="button"
              aria-expanded={historyExpanded}
              aria-controls="reservation-payment-history"
              data-attr="reservation-detail.payment-history-toggle"
              onClick={() => setHistoryExpanded(!historyExpanded)}
              className={cn(
                "flex min-h-8 items-center justify-between w-full",
                "corner-s",
                "text-body-s",
                "text-muted-foreground transition-colors",
                "hover:text-foreground pointer-coarse:min-h-11",
              )}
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
                  const deletionBlock = paymentDeletionBlock(payment);
                  const stripeAccount = stripePaymentAccountOf(payment, stripeAccess);
                  const stripeRefund =
                    payment.method === "stripe"
                      ? stripeRefundAvailability(payment, {
                          payments,
                          refunds,
                          disputes,
                          canRefund: stripeAccess.canRefund,
                        })
                      : null;
                  const opensRowInStripe =
                    payment.method === "stripe" &&
                    opensInStripe(payment) &&
                    !stripeAccount.shared &&
                    stripeAccount.dashboardKind !== "none";
                  const hasStripeActions =
                    stripeRefund !== null && (stripeRefund.state !== "hidden" || opensRowInStripe);
                  return (
                    <div key={payment.id} className="flex items-center gap-l py-l text-body-s">
                      <div className="flex min-w-0 flex-1 items-center gap-m">
                        <div
                          className={cn(
                            "flex shrink-0 items-center justify-center w-6 h-6 corner-full",
                            payment.method === "stripe" ? "bg-[#635BFF]/10" : "bg-muted",
                          )}
                        >
                          {METHOD_ICONS[payment.method]}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-s">
                            <span className="font-medium">{getTypeLabel(payment)}</span>
                            {payment.method === "stripe" && (
                              <Badge variant="submitted" size="xs">
                                Stripe
                              </Badge>
                            )}
                            {payment.retainedFromPaymentId && (
                              <Badge variant="secondary" size="xs">
                                {t("lateFee.keptFromDeposit")}
                              </Badge>
                            )}
                            {payment.status === "authorized" &&
                              depositHoldRowKind(payment) !== "release_pending" && (
                                <Badge variant="pending" size="xs">
                                  {t("payment.statusAuthorized")}
                                </Badge>
                              )}
                            {depositHoldRowKind(payment) === "release_pending" && (
                              <Badge variant="secondary" size="xs">
                                {t("payment.statusReleasePending")}
                              </Badge>
                            )}
                            {(depositHoldRowKind(payment) === "failed" ||
                              refundState === "failed") && (
                              <Badge variant="expired" size="xs">
                                {t("payment.statusFailed")}
                              </Badge>
                            )}
                            {/* Refunded in full as Stripe counts it: said refunded once known made */}
                            {payment.status === "refunded" && (
                              <Badge variant="expired" size="xs">
                                {t(
                                  REFUNDED_PAYMENT_LABEL[
                                    refundedPaymentState(payment, payments, refunds)
                                  ],
                                )}
                              </Badge>
                            )}
                            {refundState === "processing" || refundState === "issued" ? (
                              <Badge variant="progress" size="xs">
                                {t(
                                  refundState === "processing"
                                    ? "payment.refundProcessing"
                                    : "payment.refundIssued",
                                )}
                              </Badge>
                            ) : (
                              refundState &&
                              payment.type !== "deposit_return" && (
                                <Badge variant="secondary" size="xs">
                                  {t("payment.refundBadge")}
                                </Badge>
                              )
                            )}
                            {payment.status === "cancelled" && (
                              <Badge variant="expired" size="xs">
                                {t("payment.statusCancelled")}
                              </Badge>
                            )}
                            {/* Taken on the account the store left for its own: refunded from it. */}
                            {stripeAccount.legacy && (
                              <Badge variant="tertiary" size="xs">
                                {tMigration("legacy.badge")}
                              </Badge>
                            )}
                          </div>
                          {/* When it was paid, or asked for when it never was (a failed hold). */}
                          {payment.paidAt || payment.createdAt ? (
                            <p className="truncate text-body-xs text-muted-foreground">
                              {formatStoreDate(
                                new Date(payment.paidAt ?? payment.createdAt),
                                timezone,
                                "SHORT_DATE_AT_TIME",
                                formatLocale,
                              )}
                            </p>
                          ) : null}
                          {refundFailure && (
                            <FieldError className="text-body-xs">
                              {t("payment.stripeRefund.failedRow", {
                                reason: t(`payment.stripeRefund.failures.${refundFailure}`),
                              })}
                            </FieldError>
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
                            // Kept from the deposit: that money came in with it.
                            !payment.retainedFromPaymentId &&
                            !refundState &&
                            parseFloat(payment.amount) > 0 &&
                            "text-reservation-confirmed-text",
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
                        {refundState === "failed" || payment.retainedFromPaymentId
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
                          dashboardKind={stripeAccount.dashboardKind}
                          legacyAccount={stripeAccount.legacy}
                          readOnly={readOnly}
                          onRefund={() => setOnlinePaymentToRefund(payment.id)}
                        />
                      ) : isManualPaymentRefundEligible(payment, payments) ||
                        payment.method !== "stripe" ? (
                        <DropdownMenu>
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <DropdownMenuTrigger
                                  disabled={readOnly}
                                  render={
                                    <Button
                                      size="icon-xs"
                                      touch
                                      variant="ghost"
                                      className="shrink-0 text-muted-foreground"
                                      aria-label={`${tCommon("actions")} · ${getTypeLabel(payment)} ${money(payment.amount)}`}
                                      data-attr="reservation-detail.payment-row-actions"
                                    />
                                  }
                                />
                              }
                            >
                              <MoreHorizontal className="size-4" />
                            </TooltipTrigger>
                            <TooltipContent>{tCommon("actions")}</TooltipContent>
                          </Tooltip>
                          <DropdownMenuContent align="end" className="w-44">
                            {isManualPaymentRefundEligible(payment, payments) && (
                              <DropdownMenuItem onClick={() => setPaymentToRefund(payment)}>
                                <ArrowDownLeft className="h-4 w-4 mr-m" />
                                {t("payment.refundAction")}
                              </DropdownMenuItem>
                            )}
                            {payment.method === "stripe" ? null : deletionBlock ? (
                              <BlockedMenuItem
                                icon={<Trash2 className="h-4 w-4 mr-m" />}
                                label={tCommon("delete")}
                                reason={t(`payment.deleteBlocked.${deletionBlock}`)}
                                hint={t(`payment.deleteBlockedHint.${deletionBlock}`)}
                              />
                            ) : (
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => {
                                  setPaymentToDelete(payment);
                                  setDeleteDialogOpen(true);
                                }}
                              >
                                <Trash2 className="h-4 w-4 mr-m" />
                                {tCommon("delete")}
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        // Keeps the amounts aligned on a row without actions.
                        <span aria-hidden className="h-7 w-7 shrink-0 pointer-coarse:w-11" />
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
  );

  return (
    <TooltipProvider>
      <Sheet open={ledgerOpen} onOpenChange={(open) => onLedgerOpenChange?.(open)}>
        {/* The footer's « Fermer » is the way out (at its start): no second one in the corner. */}
        <SheetPopup side="right" showCloseButton={false} data-ledger-sheet>
          <SheetHeader>
            <SheetTitle>{t("payment.title")}</SheetTitle>
            <SheetDescription className="flex flex-wrap items-center gap-s">
              {t("counter.ledgerPaid", { paid: money(rentalPaid), total: money(rental) })}
              <PaymentStatusBadge
                status={status}
                rentalAmount={rental}
                rentalPaid={rentalPaid}
                depositAmount={deposit}
                depositCollected={depositCollected}
                depositReturned={depositReturned}
                depositStillToReturn={depositToReturn}
                depositAuthorized={depositStatusVal === "authorized" && !authorizationExpired}
                lateFeeDue={lateFeeDue}
                currency={currency}
              />
            </SheetDescription>
          </SheetHeader>
          <SheetPanel className="space-y-xxl">
            {ledgerTop}
            {card}
          </SheetPanel>
          <SheetFooter>
            <SheetClose render={<Button variant="ghost" />}>{tCommon("close")}</SheetClose>
            <Button
              disabled={readOnly}
              data-attr="reservation-detail.ledger-record-payment"
              onClick={() => openPaymentModal("rental", rentalRemaining || undefined)}
            >
              <Wallet data-slot="icon" />
              {t("payment.recordPayment")}
              {recordShortcut && !readOnly ? (
                <Kbd variant="inline" className="ms-xs pointer-coarse:hidden">
                  {recordShortcut}
                </Kbd>
              ) : null}
            </Button>
          </SheetFooter>
        </SheetPopup>
      </Sheet>

      {/* Record Payment Modal: what is being paid at the top (a tap to change
          it), the amount large and ready to type, the method in one tap, the
          note only on demand. Enter records. A dense form: a plain header, no
          Ciel (DA.md, « En-tête héros des dialogues »). */}
      <Dialog open={paymentModalOpen} onOpenChange={(open) => handlePaymentModalOpenChange(open)}>
        <DialogPopup className="max-w-sm" initialFocus={paymentAmountRef}>
          <DialogHeader>
            <DialogTitle>
              {fromDeposit ? t("lateFee.keep") : t("payment.recordPayment")}
            </DialogTitle>
            <DialogDescription>
              {fromDeposit
                ? t("lateFee.keepDescription")
                : paymentType === "late_fee"
                  ? t("lateFee.recordDescription")
                  : paymentType === "rental"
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
              <div className="space-y-xxl">
                {/* What is paid: a segmented choice, set by the button that
                    opened the dialog. Two by two once the late fees join them. */}
                {!fromDeposit && (
                  <ToggleGroup
                    aria-label={t("payment.type")}
                    variant="outline"
                    className={cn("w-full", paymentTypeOptions.length > 3 && "flex-wrap gap-m")}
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
                        className={cn(
                          "h-11 flex-1 px-m text-body-m sm:h-9",
                          paymentTypeOptions.length > 3 && "basis-[calc(50%-0.25rem)] edge-s!",
                        )}
                      >
                        {option.label}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                )}

                <div className="space-y-s">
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
                      className="h-14 pr-[calc(var(--space-xxl)*5/3)] text-body-xxl font-heavy tabular-nums sm:text-body-xxl *:h-full"
                    />
                    <span className="text-muted-foreground absolute top-1/2 right-4 -translate-y-1/2 text-body-l">
                      {currencySymbol}
                    </span>
                  </div>
                  <p className="text-muted-foreground text-body-s tabular-nums">
                    {paymentType === "adjustment"
                      ? t("payment.adjustmentHint")
                      : paymentType === "rental"
                        ? t("payment.rentalRemaining", {
                            formattedAmount: money(rentalRemaining),
                          })
                        : paymentType === "late_fee"
                          ? t("lateFee.remaining", { amount: money(lateFeeDue) })
                          : t("payment.depositRemaining", {
                              formattedAmount: money(depositRemaining),
                            })}
                  </p>
                </div>

                {/* How: every method in sight, one tap; none for a fee kept from the deposit. */}
                {!fromDeposit && (
                  <div className="space-y-s">
                    <Label id="record-payment-method">{t("payment.method")}</Label>
                    <ToggleGroup
                      aria-labelledby="record-payment-method"
                      variant="outline"
                      className="flex w-full flex-wrap gap-m"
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
                          className={cn(
                            "h-11 grow basis-[calc(50%-0.25rem)] justify-center gap-m",
                            "edge-s! px-l",
                            "text-body-m",
                            "data-pressed:border-primary data-pressed:bg-primary/8 data-pressed:text-primary sm:h-10 sm:basis-auto",
                          )}
                        >
                          {METHOD_ICONS[option.value]}
                          <span>{option.label}</span>
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </div>
                )}

                {/* The note, in sight like the rest: optional, two lines. */}
                <div className="space-y-s">
                  <Label htmlFor="record-payment-notes">
                    {t("payment.notes")}
                    <span className="text-muted-foreground ml-xs font-regular">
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
                  />
                </div>
              </div>
            </DialogPanel>
          </form>

          <DialogFooter>
            <Button
              data-dismiss
              type="button"
              disabled={readOnly}
              variant="ghost"
              onClick={() => handlePaymentModalOpenChange(false)}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="submit"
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
          <DialogHeader>
            <DialogTitle>{t("payment.returnDeposit")}</DialogTitle>
            <DialogDescription>{t("payment.returnDepositDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-xl">
              <div className="p-l corner-m bg-muted space-y-m text-body-m">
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
                {lateFeesKept > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("payment.types.lateFee")}</span>
                    <span>-{money(lateFeesKept)}</span>
                  </div>
                )}
                {damagesKept > 0 && (
                  <div className="flex justify-between text-destructive">
                    <span>{t("payment.damagesDeducted")}</span>
                    <span>-{money(damagesKept)}</span>
                  </div>
                )}
                <div className="edge-t-s pt-m flex justify-between font-medium">
                  <span>{t("payment.suggestedReturn")}</span>
                  <span className="text-reservation-confirmed-text">
                    {money(suggestedReturnAmount)}
                  </span>
                </div>
              </div>

              <div className="space-y-m">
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
                    className="pr-[calc(var(--space-xxl)*4/3)]"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-body-m">
                    {currencySymbol}
                  </span>
                </div>
              </div>

              <div className="space-y-m">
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

              <div className="space-y-m">
                <Label>
                  {t("payment.notes")}
                  <span className="text-muted-foreground font-regular ml-xs">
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
              data-dismiss
              disabled={readOnly}
              variant="ghost"
              onClick={() => handleDepositReturnModalOpenChange(false)}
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
      <Dialog open={damageModalOpen} onOpenChange={(open) => handleDamageModalOpenChange(open)}>
        <DialogPopup className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("payment.recordDamage")}</DialogTitle>
            <DialogDescription>{t("payment.recordDamageDescription")}</DialogDescription>
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-xl">
              <div className="space-y-m">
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
                    className="pr-[calc(var(--space-xxl)*4/3)]"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-body-m">
                    {currencySymbol}
                  </span>
                </div>
              </div>

              <div className="space-y-m">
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

              <div className="space-y-m">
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
                <p className="text-body-s text-muted-foreground">{t("payment.damageNotesHint")}</p>
              </div>
            </div>
          </DialogPanel>

          <DialogFooter>
            <Button
              data-dismiss
              disabled={readOnly}
              variant="ghost"
              onClick={() => handleDamageModalOpenChange(false)}
            >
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
          invoiced={paymentToRefund.invoiced === true}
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
        enabled={watchPendingRefunds ?? !readOnly}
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
                <span className="mb-xs block font-medium text-foreground tabular-nums">
                  {getTypeLabel(paymentToDelete)} · {t(`payment.methods.${paymentToDelete.method}`)}{" "}
                  · {money(paymentToDelete.amount)}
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
            <div className="space-y-xl">
              <div className="p-l corner-m bg-muted text-body-m">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("deposit.maxCapturable")}</span>
                  <span className="font-medium">{money(deposit)}</span>
                </div>
              </div>

              {lateFeeDue > 0 && (
                <div className="space-y-m">
                  <Label htmlFor="captureLateFee">{t("payment.types.lateFee")}</Label>
                  <div className="relative">
                    <Input
                      id="captureLateFee"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={captureLateFee}
                      onChange={(e) => setCaptureLateFee(e.target.value)}
                      placeholder={amountPlaceholder}
                      className="pr-[calc(var(--space-xxl)*2)]"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-body-m">
                      {currencySymbol}
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-m">
                <Label htmlFor="captureAmount">
                  {lateFeeDue > 0 ? t("lateFee.captureOther") : t("deposit.captureAmount")}
                </Label>
                <div className="relative">
                  <Input
                    id="captureAmount"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={captureAmount}
                    onChange={(e) => setCaptureAmount(e.target.value)}
                    placeholder={amountPlaceholder}
                    className="pr-[calc(var(--space-xxl)*2)]"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-body-m">
                    {currencySymbol}
                  </span>
                </div>
              </div>

              {/* The late fees say why by themselves. */}
              {captureNeedsReason && (
                <div className="space-y-m">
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
                  <p className="text-body-s text-muted-foreground">
                    {t("deposit.captureReasonHint")}
                  </p>
                </div>
              )}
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
              {lateFeeDue > 0 && typedCapture.ok ? ` · ${money(typedCapture.amount)}` : null}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      {/* Release Deposit Confirmation */}
      <AlertDialog open={releaseDialogOpen} onOpenChange={setReleaseDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deposit.releaseTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deposit.releaseDescription", {
                amount: money(deposit),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose
              render={<Button disabled={readOnly} variant="ghost" />}
              disabled={isLoading}
            >
              {tCommon("cancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button disabled={readOnly} isPending={isLoading} />}
              onClick={handleRelease}
              disabled={isLoading}
            >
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
        lateFeeDue={lateFeeDue}
        initialType={requestPaymentType}
      />

      {lateFeeDialog && lateFee && lateFees ? (
        <LateFeeDialog
          mode={lateFeeDialog}
          standing={lateFees}
          cap={lateFee.ruleSnapshot.cap === null ? null : Number(lateFee.ruleSnapshot.cap)}
          currency={currency}
          isPending={updateLateFeeMutation.isPending}
          onSubmit={(request) => void handleUpdateLateFee(request)}
          onClose={() => setLateFeeDialog(null)}
        />
      ) : null}

      <DepositAuthorizationLinkDialog
        authorizationUrl={authorizationUrl}
        onClose={() => setAuthorizationUrl(null)}
      />
    </TooltipProvider>
  );
}

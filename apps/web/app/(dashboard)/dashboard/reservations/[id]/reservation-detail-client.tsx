"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useNow, useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ComponentProps, useContext, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Archive,
  Ban,
  Building2,
  Check,
  CreditCard,
  Download,
  Eye,
  FileSignature,
  Link2,
  Mail,
  PackageCheck,
  PackageOpen,
  Pencil,
  Printer,
  ReceiptText,
  Send,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  Wallet,
  XCircle,
} from "lucide-react";

import type { LateFee } from "@louez/api/contracts/late-fees";
import { describeShortfallLine } from "@louez/api/contracts/reservations";
import { isArchivableReservationStatus } from "@louez/api/contracts/reservation-archive";
import type { ReservationItemDetailsView } from "@louez/api/services/customer-fields-online";
import type { ConfirmationStockPreview } from "@louez/api/services/reservation-inventory";
import { isReservationEditable } from "@louez/api/services/reservation-editable";
import {
  DEFAULT_CONTRACT_SIGNATURE_MODE,
  isRecordedInspection,
  type ContractSignatureMode,
} from "@louez/types";
import { Button, toastManager } from "@louez/ui";
import {
  cn,
  depositHoldRowKind,
  describeLineAttributes,
  getRentalOverpaid,
  getRentalRemaining,
  getReservationRentalAmount,
  isPaymentReceipt,
  isReservationCatchUp,
  resolveReservationBilling,
} from "@louez/utils";

import { isPlaceholderCustomerEmail } from "@/components/dashboard/util.advisor-conversation";
import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { UnitAssignmentSelector } from "@/components/dashboard/unit-assignment-selector";
import { canTraverseHistory } from "@/components/native/util.native-back";
import { useHideMobileTabBar } from "@/hooks/use-mobile-tab-bar-hidden";
import { useNativeApp } from "@/hooks/use-native-app";
import { getDashboardReservationBackHref } from "@/lib/dashboard/util.reservation-navigation";
import { ContractDownloadContext } from "@/lib/document-previews/contract-download-context";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";
import {
  reservationAnalyticsActions,
  type ReservationAnalyticsAction,
} from "@/lib/product-analytics/analytics-events";
import {
  captureReservationActionStarted,
  captureReservationQuickActionClicked,
  captureReservationQuickActionsViewed,
  captureReservationViewed,
} from "@/lib/product-analytics/reservation-analytics-client";
import { reservationsMutations, reservationsQueries } from "@/lib/queries/reservations.queries";
import {
  getDamageFees,
  getDepositStillToReturn,
  getDepositTotals,
  getRentalPaid,
  hasLiveDepositAuthorization,
  isMoneyCollectedInStatus,
  refundStatusByRow,
} from "@/lib/reservations/util.payment-status";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";

import type { ReservationReturn } from "@louez/api/contracts/reservations";

import { ActivityTimelineV2 } from "./activity-timeline-v2";
import { CancelReturnDialog } from "./cancel-return-dialog";
import { DepositReturnFollowUpCard } from "./deposit-return-follow-up-card";
import type { ReservationInvoiceDocument } from "./invoice-documents-card";
import { PartialReturnDialog } from "./partial-return-dialog";
import { ReservationArchiveDialog } from "./reservation-archive-dialog";
import { ReservationArchivedBanner } from "./reservation-archived-banner";
import { ReservationBillingDialog } from "./reservation-billing-dialog";
import {
  MAX_POINTS,
  PrimaryTransition,
  ReservationCounterPanel,
} from "./reservation-counter-panel";
import { ReservationDocumentsSection } from "./reservation-documents-section";
import {
  ReservationHeader,
  type ReservationMenuEntry,
  type ReservationMenuGroup,
} from "./reservation-header";
import { ReservationItemDetailsSheet } from "./reservation-item-details-sheet";
import { OPEN_PRICE_BREAKDOWN_EVENT, ReservationItemsCard } from "./reservation-items-card";
import { ReservationLineReturns } from "./reservation-line-returns";
import { ReservationNotesDialog } from "./reservation-notes-dialog";
import {
  ReservationPageProvider,
  useReservationPage,
  type CounterRefundState,
} from "./reservation-page-context";
import { CustomerSection, ReadingSection, WhenSentence } from "./reservation-reading-sections";
import { SendEmailModal } from "./send-email-modal";
import { IN_CARD_BUTTON } from "./split-action";
import {
  UnifiedPaymentSection,
  type PaymentLedgerFocus,
  type PaymentMethod,
} from "./unified-payment-section";
import { useCounterFormat } from "./use-counter-format";
import { useFitsScrollport } from "./use-fits-scrollport";
import { useReservationAccessLink } from "./use-reservation-access-link";
import { useReservationShortcuts } from "./use-reservation-shortcuts";
import { useReservationTransitions } from "./use-reservation-transitions";
import { acceptStockDecision } from "./util.accept-stock";
import { withoutRepeatedPayments } from "./util.activity-timeline";
import { hasInspectableLines } from "./util.inspectable-lines";
import { getMobileReservationQuickActions } from "./util.mobile-reservation-quick-actions";
import {
  canReturnInPart,
  lineName,
  lineReturnState,
  type LineReturnState,
} from "./util.partial-returns";
import {
  paymentActionRequest,
  type ManualPaymentMethod,
  type PaymentActionKind,
  type PaymentActionOutcome,
  type PaymentActionRequest,
} from "./util.payment-action";
import { visibleActivity } from "./util.preparation-activity";
import { lateFeesUndoneBy, lateFeeStanding } from "./util.return-late-fee";
import {
  buildCounterModel,
  shortName,
  type CounterActionId,
  type CounterPrimaryKind,
  type CounterStock,
} from "./util.reservation-counter";

type InspectionMode = "optional" | "recommended" | "required";

// `reservations.get`, as the page reads it (the landing demos give a fixture).
type ReservationLike = any;

interface InspectionData {
  id: string;
  type: "departure" | "return";
  status: "draft" | "completed" | "signed";
  hasDamage: boolean;
  itemCount: number;
  photoCount: number;
  createdAt: Date | string;
  signedAt?: Date | string | null;
}

/** A return date the customer asked for, still to review. */
interface ReservationDateRequest {
  id: string;
  dateLabel: string;
  reason: string | null;
}

interface ReservationDetailClientProps {
  reservationId: string;
  initialReservation: ReservationLike;
  storeSlug: string;
  currency: string;
  storeTimezone?: string;
  smsConfigured: boolean;
  stripeConfigured: boolean;
  inspectionSettings: { enabled: boolean; mode: InspectionMode };
  contractSignatureMode?: ContractSignatureMode;
  /** The store marks confirmed reservations prepared (`reservationPreparationEnabled`). */
  preparationEnabled?: boolean;
  showStoreLocations: boolean;
  departureInspection: InspectionData | null;
  returnInspection: InspectionData | null;
  defaultPaymentMethod?: PaymentMethod;
  invoices: ReservationInvoiceDocument[];
  canGenerateInvoice: boolean;
  /** "Détails de la location", read with the page. */
  initialItemDetails?: ReservationItemDetailsView[];
  /** The customer's own note (their page's "Notes"), read with the page. */
  customerNote?: string | null;
  /** What the member may do with a payment taken online; nothing when not given. */
  stripeAccess?: Omit<StripeAccess, keyof StripeAccountsReading> & Partial<StripeAccountsReading>;
  /**
   * The Stripe accounts' reading (dashboard kind, shared ones), streamed after
   * the page: until it lands, every account counts as shared.
   */
  stripeAccounts?: Promise<StripeAccountsReading>;
  readOnly?: boolean;
  /** The member may write. */
  canWrite?: boolean;
  /** The dashboard's store: the partner the reservation is credited to. */
  storeId?: string;
  /** The store's name, for a leg in its only shop. */
  storeName?: string;
  /** The store's partial return e-mail is on (Settings > Notifications). */
  partialReturnEmailEnabled?: boolean;
  /** Whether a unit coming back damaged may go into maintenance from the partial return. */
  partialReturnMaintenanceAllowed?: boolean;
  /** A return date the customer asks for: the counter's first open point. */
  dateRequest?: ReservationDateRequest | null;
  onBack?: () => void;
  onPreviewEmail?: () => void;
}

type StripeAccess = ComponentProps<typeof UnifiedPaymentSection>["stripeAccess"];
export type StripeAccountsReading = Pick<
  StripeAccess,
  "dashboardKindByAccount" | "sharedAccountIds"
>;

const NO_STRIPE_ACCESS = {
  canRefund: false,
  canOpenStripe: false,
  activeStripeAccountId: null,
  dashboardKindByAccount: {},
  sharedAccountIds: [],
} as const;

const LIST_STATUS: Record<string, string> = {
  rejected: "cancelled",
  declined: "cancelled",
};

const STICKY_GAP = 24;

function toDate(value: Date | string | null | undefined) {
  if (!value) return null;
  return value instanceof Date ? value : new Date(value);
}

/**
 * The reservation page: the reading on the left (customer, when and where,
 * the gear, the papers, the history), the counter on the right (the next
 * transition, the money, what is still open), sticky while it fits. Every
 * action runs the page's real mutations and dialogs; the data stays live.
 */
export function ReservationDetailClient(props: ReservationDetailClientProps) {
  const { reservationId, initialReservation, readOnly = false } = props;
  const reservationQuery = useQuery({
    ...reservationsQueries.detail(reservationId),
    enabled: !readOnly,
    initialData: initialReservation,
    placeholderData: (prev) => prev,
  });
  const reservation = readOnly ? initialReservation : reservationQuery.data;

  // A reload that failed: the page keeps the last loaded reservation and says
  // it may be out of date, with « Réessayer » (no data at all: the error alone).
  const loadFailed = !readOnly && reservationQuery.isError;
  const retryLoad = () => void reservationQuery.refetch();

  if (!reservation) {
    return loadFailed ? (
      <QueryErrorState onRetry={retryLoad} isRetrying={reservationQuery.isFetching} />
    ) : null;
  }

  return (
    <ReservationDetailView
      {...props}
      reservation={reservation}
      loadError={
        loadFailed ? (
          <QueryErrorState
            variant="inline"
            onRetry={retryLoad}
            isRetrying={reservationQuery.isFetching}
          />
        ) : null
      }
    />
  );
}

function ReservationDetailView({
  reservationId,
  initialReservation,
  reservation,
  loadError,
  currency,
  storeTimezone,
  stripeConfigured,
  inspectionSettings,
  contractSignatureMode = DEFAULT_CONTRACT_SIGNATURE_MODE,
  preparationEnabled = false,
  showStoreLocations,
  departureInspection,
  returnInspection,
  defaultPaymentMethod,
  invoices,
  canGenerateInvoice,
  initialItemDetails,
  customerNote,
  stripeAccess: givenStripeAccess = NO_STRIPE_ACCESS,
  stripeAccounts: stripeAccountsPromise,
  readOnly = false,
  canWrite = false,
  storeId,
  storeName,
  partialReturnEmailEnabled = false,
  partialReturnMaintenanceAllowed = false,
  dateRequest = null,
  onBack,
  onPreviewEmail,
}: ReservationDetailClientProps & { reservation: ReservationLike; loadError: React.ReactNode }) {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const { isNativeApp } = useNativeApp();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const isMobile = useIsMobile();
  const now = useNow({ updateInterval: 60_000 });
  const inheritedDownloadContract = useContext(ContractDownloadContext);
  const writes = canWrite && !readOnly;

  // ── Dialog state ─────────────────────────────────────────────────────────
  const [paymentAction, setPaymentAction] = useState<PaymentActionRequest | null>(null);
  const paymentActionClosed = useRef<((outcome: PaymentActionOutcome) => void) | null>(null);
  const [ledger, setLedger] = useState<{ open: boolean; focus: PaymentLedgerFocus | null }>({
    open: false,
    focus: null,
  });
  const [partialReturnOpen, setPartialReturnOpen] = useState(false);
  const [returnToCancel, setReturnToCancel] = useState<{
    entry: ReservationReturn;
    productName: string;
  } | null>(null);
  const [billingOpen, setBillingOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [itemDetailsOpen, setItemDetailsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [phoneMenuOpen, setPhoneMenuOpen] = useState(false);
  const [unitEditorItemId, setUnitEditorItemId] = useState<string | null>(null);

  const requestPaymentAction = (
    kind: PaymentActionKind,
    amount?: number,
    onClosed?: ((outcome: PaymentActionOutcome) => void) | ManualPaymentMethod,
    method?: ManualPaymentMethod,
  ) => {
    paymentActionClosed.current = typeof onClosed === "function" ? onClosed : null;
    setPaymentAction(
      paymentActionRequest(kind, amount, typeof onClosed === "string" ? onClosed : method),
    );
  };
  const handlePaymentActionClosed = (outcome: PaymentActionOutcome) => {
    const onClosed = paymentActionClosed.current;
    paymentActionClosed.current = null;
    setPaymentAction(null);
    onClosed?.(outcome);
  };
  const openLedger = (focus: PaymentLedgerFocus) => setLedger({ open: true, focus });

  // ── What the reservation says ────────────────────────────────────────────
  const status: string = reservation.status || "pending";
  const payments = reservation.payments ?? [];

  // The Stripe accounts' reading, kept with the promise it came from: a
  // refresh sends a new one, and the old reading no longer counts. A failed
  // read leaves every account shared.
  const [stripeReading, setStripeReading] = useState<{
    from: Promise<StripeAccountsReading>;
    reading: StripeAccountsReading;
  } | null>(null);
  useEffect(() => {
    if (!stripeAccountsPromise) return;
    let live = true;
    stripeAccountsPromise.then(
      (reading) => {
        if (live) setStripeReading({ from: stripeAccountsPromise, reading });
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [stripeAccountsPromise]);
  const stripeAccounts =
    stripeReading && stripeReading.from === stripeAccountsPromise ? stripeReading.reading : null;
  const stripeAccess: StripeAccess = {
    dashboardKindByAccount: {},
    sharedAccountIds: [],
    ...givenStripeAccess,
    ...(stripeAccounts ??
      (stripeAccountsPromise
        ? {
            // Not read yet: every account a row opens on counts as shared.
            dashboardKindByAccount: {},
            sharedAccountIds: payments
              .map(
                (payment: { stripeAccountId?: string | null }) =>
                  payment.stripeAccountId ?? givenStripeAccess.activeStripeAccountId,
              )
              .filter((accountId: string | null | undefined): accountId is string =>
                Boolean(accountId),
              ),
          }
        : {})),
  };
  const items = Array.isArray(reservation.items) ? reservation.items : [];
  const startDate = toDate(reservation.startDate) ?? new Date();
  const endDate = toDate(reservation.endDate) ?? new Date();
  const customer = reservation.customer ?? null;
  const customerName = customer ? `${customer.firstName} ${customer.lastName}`.trim() : "";
  const hasEmail = Boolean(customer?.email) && !isPlaceholderCustomerEmail(customer?.email);

  const rental = getReservationRentalAmount(reservation);
  const rentalPaid = getRentalPaid(payments, currency);
  const rentalDue = getRentalRemaining(reservation, rentalPaid, currency);
  const depositAmount = parseFloat(reservation.depositAmount || "0");
  const depositTotals = getDepositTotals(payments);
  const depositStillToReturn = getDepositStillToReturn(payments);
  const hasLiveHold = hasLiveDepositAuthorization(reservation);
  const hasOnlinePaymentPending = payments.some(
    (payment: any) =>
      payment.method === "stripe" &&
      payment.type === "rental" &&
      payment.status === "pending" &&
      isPaymentReceipt(payment),
  );
  // Inspections cover lines of the catalog only: none to ask for without one.
  const inspectable = inspectionSettings.enabled && hasInspectableLines(items);
  const hasDeparture = isRecordedInspection(departureInspection?.status);
  const hasReturn = isRecordedInspection(returnInspection?.status);
  const preparation = preparationEnabled
    ? {
        preparedAt: toDate(reservation.preparedAt),
        preparedByName: reservation.preparedBy?.name ?? null,
        token: reservation.preparationToken,
      }
    : null;
  const returnsInPart = canReturnInPart(status, items);
  // The rule it was created with, and what its late returns cost; null without a rule.
  const lateFee: LateFee | null = reservation.lateFee ?? null;
  // Money owed now (confirmed, ongoing, completed); recording and asking stay open in
  // every status, as in prod: this only decides where a damage can be declared.
  const collectsMoney = isMoneyCollectedInStatus(status);
  // The contract is offered once the booking is on (not a request, a quote, one called off).
  const showContract = !["pending", "quote", "cancelled", "rejected", "declined"].includes(status);

  // A refund asked through Louez that Stripe has not settled well.
  const refundStatuses = refundStatusByRow(reservation.refunds ?? []);
  const refund: CounterRefundState | null = (() => {
    let state: CounterRefundState["state"] | null = null;
    let amount = 0;
    for (const payment of payments) {
      const rowStatus = refundStatuses.get(payment.id);
      if (rowStatus !== "pending" && rowStatus !== "failed") continue;
      if (rowStatus === "failed") state = "failed";
      else state ??= "pending";
      amount += Math.abs(Number(payment.amount) || 0);
    }
    return state ? { state, amount } : null;
  })();
  // An open dispute on an online payment: refunds wait for it.
  const openDispute = (reservation.disputes ?? []).find(
    (dispute: { status: string }) => dispute.status === "open",
  ) as { paymentId: string } | undefined;
  const disputedAmount = openDispute
    ? Math.abs(
        Number(payments.find((payment: any) => payment.id === openDispute.paymentId)?.amount) || 0,
      )
    : null;

  // ── The stock check Accept runs, read ahead (requests and quotes) ────────
  const takesStockCheck = !readOnly && (status === "pending" || status === "quote");
  const stockQuery = useQuery({
    ...reservationsQueries.confirmationStock(reservationId),
    enabled: takesStockCheck,
    retry: false,
    // A tab left open reads the stock again when the team comes back to it.
    refetchOnWindowFocus: true,
  });
  // The procedure declares no output schema: its service's type.
  const stockPreview = stockQuery.data as ConfirmationStockPreview | undefined;
  const stock: CounterStock = !takesStockCheck
    ? undefined
    : stockQuery.isPending
      ? undefined
      : stockQuery.isError || !stockPreview
        ? null
        : stockPreview.unitConflicts.length > 0
          ? {
              state: "units",
              identifiers: stockPreview.unitConflicts.map((conflict) => conflict.identifier),
            }
          : stockPreview.capacityShortfalls.length > 0
            ? {
                state: "short",
                lines: stockPreview.capacityShortfalls.map(toStockLine),
                bufferLines: stockPreview.bufferOnlyShortfalls.map(toStockLine),
                minutes: stockPreview.turnoverBufferMinutes,
              }
            : stockPreview.bufferOnlyShortfalls.length > 0
              ? {
                  state: "buffer",
                  lines: stockPreview.bufferOnlyShortfalls.map(toStockLine),
                  minutes: stockPreview.turnoverBufferMinutes,
                }
              : { state: "free" };

  // ── The queue: the same status, in the list's order (J / K) ──────────────
  const listStatus = LIST_STATUS[status] ?? status;
  const pastList = listStatus === "completed" || listStatus === "cancelled";
  const queueQuery = useQuery({
    ...reservationsQueries.list({
      status: listStatus as never,
      archived: "exclude",
      sort: "startDate",
      sortDirection: pastList ? "desc" : "asc",
      limit: 100,
    }),
    enabled: !readOnly,
    staleTime: 60_000,
  });
  const returnTo = searchParams.get("returnTo");
  const withReturnTo = (href: string) =>
    returnTo ? `${href}?${new URLSearchParams({ returnTo }).toString()}` : href;
  const queueRows: Array<{ id: string }> = queueQuery.data?.items ?? [];
  const queueIndex = queueRows.findIndex((row) => row.id === reservationId);
  const previousHref =
    queueIndex > 0 ? withReturnTo(`/dashboard/reservations/${queueRows[queueIndex - 1].id}`) : null;
  const nextHref =
    queueIndex >= 0 && queueIndex < queueRows.length - 1
      ? withReturnTo(`/dashboard/reservations/${queueRows[queueIndex + 1].id}`)
      : null;
  const backHref = returnTo
    ? getDashboardReservationBackHref(returnTo)
    : `/dashboard/reservations?status=${listStatus}`;
  // Back goes where the owner came from (home, inbox, a customer, a product…), as
  // in prod; the list is only the fallback when the page opened on its own. J / K
  // replace the entry, so Back never walks through the reservations in between.
  // In the app, the page before in the tab's history always wins: a
  // reservation opened from a customer, in the Customers tab, goes back there.
  const goBack =
    onBack ??
    (readOnly
      ? undefined
      : () => {
          const stepsBack = isNativeApp
            ? canTraverseHistory(window, -1)
            : !returnTo && window.history.length > 1;
          if (stepsBack) router.back();
          else router.push(backHref);
        });

  // Signed, and for the terms as they stand: a contract changed since asks again.
  const contractSigned = reservation.contract.status === "signed";

  // ── Transitions and links ────────────────────────────────────────────────
  const transitions = useReservationTransitions({
    readOnly,
    reservationId,
    status,
    customerName,
    customerHasEmail: hasEmail,
    customerNote,
    rentalAmount: rental,
    rentalPaid,
    depositAmount,
    depositCollected: depositTotals.collected,
    depositReturned: depositTotals.returned,
    depositHeld: depositTotals.held,
    hasActiveAuthorization: hasLiveHold,
    currency,
    inspectionEnabled: inspectable,
    inspectionMode: inspectionSettings.mode,
    hasDepartureInspection: hasDeparture,
    hasReturnInspection: hasReturn,
    contractSigned,
    contractSignatureMode,
    catchUp: isReservationCatchUp(endDate, now),
    endDate,
    hasLateFeeRule: lateFee !== null,
    preparation,
    onPaymentAction: requestPaymentAction,
    onLateFeeOwed: () => openLedger("lateFee"),
  });
  const accessLink = useReservationAccessLink(reservationId, status);
  const declineDateChange = useMutation({
    ...reservationsMutations.rejectReturnDateChange(),
    // The request leaves the page (server props), the decline enters the history (the query).
    onSuccess: async () => {
      router.refresh();
      await invalidateReservationAll(queryClient, reservationId);
    },
    onError: () => {
      toastManager.add({ title: tErrors("generic"), type: "error" });
      // Answered meanwhile, the request leaves the page too.
      router.refresh();
    },
  });

  const format = useCounterFormat({ now, timezone: storeTimezone, currency });
  const lateFees = lateFeeStanding(lateFee);
  // Cancelled, they are no money: the payments still say so.
  const lateFeeOwed =
    lateFees && (lateFees.applied > 0 || lateFees.suggested > 0) ? lateFees : null;
  const figures = {
    rentalTotal: rental,
    rentalPaid,
    rentalDue,
    rentalOverpaid: getRentalOverpaid(reservation, rentalPaid),
    damageFees: getDamageFees(payments),
    lateFee: lateFeeOwed,
    lateFeeDue: lateFeeOwed?.due ?? 0,
    hasOnlinePaymentPending,
    deposit: {
      amount: depositAmount,
      collected: depositTotals.collected,
      returned: depositTotals.returned,
      held: depositTotals.held,
      stillToReturn: depositStillToReturn,
      hasLiveHold,
      holdExpiresAt: toDate(reservation.depositAuthorizationExpiresAt),
      status: reservation.depositStatus ?? null,
      holdUnconfirmed: payments.some(
        (payment: any) => depositHoldRowKind(payment) === "unconfirmed",
      ),
    },
    refund,
  };
  // The money list's "Invoice": the latest invoice, never a credit note.
  const invoiceNumber = invoices.find((invoice) => invoice.type === "invoice")?.number ?? null;
  // The outbound leg as the sentence reads it: a delivery when the store brings the gear.
  const outboundDelivers =
    reservation.outboundMethod === "address" ||
    (!reservation.outboundMethod && Boolean(reservation.deliveryAddress));
  const model = buildCounterModel(
    {
      status,
      now,
      startDate,
      endDate,
      createdAt: toDate(reservation.createdAt) ?? now,
      updatedAt: toDate(reservation.updatedAt) ?? now,
      customerNotes: reservation.customerNotes?.trim() || null,
      activity: reservation.activity ?? [],
      contractSigned,
      contractSignatureMode,
      preparationEnabled,
      prepared: Boolean(reservation.preparedAt),
      inspectable,
      inspectionMode: inspectionSettings.mode,
      hasDepartureInspection: hasDeparture,
      hasReturnInspection: hasReturn,
      money: figures,
      hasCard: Boolean(reservation.stripePaymentMethodId),
      stripeConfigured,
      hasEmail,
      stock,
      canGenerateInvoice,
      invoiceNumber,
      dateRequest: dateRequest
        ? { dateLabel: dateRequest.dateLabel, reason: dateRequest.reason }
        : null,
      openDisputeAmount: disputedAmount,
      canReturnInPart: returnsInPart,
      delivers: outboundDelivers,
    },
    format,
  );
  // The counter is where you act: its "Mark prepared" (primary, or an open point in view)
  // leaves the Items row the state alone. Folded under "+N more" (wide only), the row keeps it.
  const counterMarksPrepared =
    model.primary?.kind === "mark-prepared" ||
    model.points.slice(0, MAX_POINTS).some((point) => point.action === "mark-prepared");

  // ── Actions ──────────────────────────────────────────────────────────────
  const recordPayment = (options?: {
    kind?: "rental" | "deposit";
    method?: ManualPaymentMethod;
    amount?: number | null;
  }) => {
    const kind = options?.kind ?? "rental";
    const amount =
      options?.amount === null
        ? undefined
        : (options?.amount ??
          (kind === "rental"
            ? rentalDue || undefined
            : transitions.pickup.deposit.remaining || undefined));
    requestPaymentAction(kind, amount, options?.method);
  };

  const downloadContract = () => {
    if (inheritedDownloadContract) {
      inheritedDownloadContract();
      return;
    }
    if (readOnly) return;
    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.downloadContract,
    });
    window.open(`/api/reservations/${reservationId}/contract`, "_blank");
  };
  const canEdit = isReservationEditable(status as never) && writes;
  const edit = () => {
    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.editReservation,
    });
    router.push(`/dashboard/reservations/${reservationId}/edit`);
  };
  const openPreparationSheet = () =>
    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.openPreparationSheet,
    });

  /**
   * Accept, or "Accept anyway": the stock is read again first. A shortfall
   * (stock or turnover buffer) always goes through the overbooking dialog, as in
   * prod: booking over the stock is confirmed there, never in one click or by a
   * shortcut. A stock that freed up accepts plainly.
   */
  const acceptOrConfirm = async () => {
    if (stock?.state !== "short" && stock?.state !== "buffer") {
      await transitions.accept();
      return;
    }
    const fresh = (await stockQuery.refetch()).data as ConfirmationStockPreview | undefined;
    const decision = acceptStockDecision(fresh);
    if (decision.kind === "accept") await transitions.accept();
    else transitions.reviewStockShortfalls(decision.refusal);
  };

  // A transition already running (a second ⌘↵, a double tap) sends nothing more.
  const primaryBusy = useRef(false);
  const primaryPending =
    transitions.isLoading || transitions.isPreparing || transitions.isGeneratingInvoice;
  const runPrimary = () => {
    if (!writes || !model.primary || primaryPending || primaryBusy.current) return;
    switch (model.primary.kind) {
      case "accept":
      case "confirm-quote":
        primaryBusy.current = true;
        void acceptOrConfirm().finally(() => {
          primaryBusy.current = false;
        });
        return;
      case "mark-prepared":
        void transitions.togglePrepared();
        return;
      case "pickup":
        transitions.pickupIntent();
        return;
      case "return":
        transitions.returnIntent();
        return;
      case "give-back-deposit":
        requestPaymentAction("depositReturn");
        return;
      case "release-hold":
        requestPaymentAction("releaseHold");
        return;
      case "cash-balance":
        // The button says "Cash": the dialog opens on cash.
        recordPayment({ method: "cash", amount: rentalDue });
        return;
      case "late-fee":
        openLedger("lateFee");
        return;
      case "generate-invoice":
        transitions.generateInvoice();
        return;
      case "refund":
        requestPaymentAction("refund");
        return;
    }
  };

  const scrollToSection = (id: string) => {
    if (id === "price-breakdown") window.dispatchEvent(new Event(OPEN_PRICE_BREAKDOWN_EVENT));
    requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };

  const run = (action: CounterActionId) => {
    switch (action) {
      case "see-planning": {
        const day = new Intl.DateTimeFormat("en-CA", {
          timeZone: storeTimezone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(startDate);
        router.push(`/dashboard/reservations?view=planning&date=${day}`);
        return;
      }
      case "reassign-units": {
        const conflictItem =
          stockPreview?.unitConflicts[0]?.reservationItemId ??
          items.find((item: any) => item.product?.trackUnits)?.id ??
          null;
        if (conflictItem) {
          setUnitEditorItemId(conflictItem);
          scrollToSection(`item-${conflictItem}`);
        }
        return;
      }
      case "view-payments":
        openLedger("payments");
        return;
      case "view-deposit":
        openLedger("deposit");
        return;
      case "view-late-fee":
        openLedger("lateFee");
        return;
      case "read-note":
        scrollToSection("customer-note");
        return;
      case "review-date-change":
        router.push(`/dashboard/reservations/${reservationId}/edit`);
        return;
      case "decline-date-change":
        if (dateRequest && !declineDateChange.isPending)
          declineDateChange.mutate({ reservationId, requestId: dateRequest.id });
        return;
      case "send-signature":
        void transitions.sendSignatureLink();
        return;
      case "sign-in-store":
        transitions.openSignInStore();
        return;
      case "request-payment":
        requestPaymentAction("requestPayment");
        return;
      case "request-deposit":
        requestPaymentAction("requestDeposit");
        return;
      case "hold-card":
        requestPaymentAction("createHold");
        return;
      case "record-deposit":
        recordPayment({ kind: "deposit" });
        return;
      case "record-rental":
        recordPayment({ amount: rentalDue });
        return;
      case "mark-prepared":
        void transitions.togglePrepared();
        return;
      case "start-departure-inspection":
        router.push(`/dashboard/reservations/${reservationId}/inspection/departure`);
        return;
      case "start-return-inspection":
        router.push(`/dashboard/reservations/${reservationId}/inspection/return`);
        return;
      case "release-hold":
        requestPaymentAction("releaseHold");
        return;
      case "give-back-deposit":
        requestPaymentAction("depositReturn");
        return;
      case "generate-invoice":
        transitions.generateInvoice();
        return;
      case "copy-link":
        if (!accessLink.isGeneratingLink) void accessLink.copyLink();
        return;
      case "partial-return":
        if (returnsInPart) setPartialReturnOpen(true);
        return;
      case "return-with-damage":
        void transitions.returnWithDamage();
        return;
    }
  };

  const shortcuts = useReservationShortcuts(
    {
      transition: writes && model.primary ? runPrimary : null,
      recordPayment: writes ? () => recordPayment() : null,
      edit: canEdit ? edit : null,
      contract: readOnly || !showContract ? null : downloadContract,
      actions: readOnly
        ? null
        : () => {
            if (window.matchMedia("(min-width: 40rem)").matches) setMenuOpen(true);
            else setPhoneMenuOpen(true);
          },
      next: nextHref ? () => router.replace(nextHref) : null,
      previous: previousHref ? () => router.replace(previousHref) : null,
      history: () => scrollToSection("history"),
    },
    !readOnly,
  );

  // ── Analytics: the page seen once ────────────────────────────────────────
  const viewCaptured = useRef(false);
  useEffect(() => {
    if (readOnly || viewCaptured.current) return;
    viewCaptured.current = true;
    captureReservationViewed({
      reservationId,
      reservationStatus:
        typeof initialReservation?.status === "string" ? initialReservation.status : null,
      properties: {
        has_deposit: Number.parseFloat(initialReservation?.depositAmount || "0") > 0,
        inspection_enabled: inspectionSettings.enabled,
        inspection_mode: inspectionSettings.mode,
      },
    });
  }, [
    readOnly,
    initialReservation,
    inspectionSettings.enabled,
    inspectionSettings.mode,
    reservationId,
  ]);

  // ── The Actions menu ─────────────────────────────────────────────────────
  const finished = ["completed", "cancelled", "rejected", "declined"].includes(status);
  const readOnlyReason = writes ? undefined : t("counter.disabled.readOnly");
  const noEmail = hasEmail ? undefined : t("counter.disabled.noEmail");
  const notOnYet = t("counter.disabled.bookingClosed");
  const noStripe = stripeConfigured ? undefined : t("counter.disabled.connectStripe");
  const signable = status === "confirmed" || status === "ongoing";
  const editEntry: ReservationMenuEntry = {
    id: "edit",
    icon: <Pencil />,
    label: t("edit.title"),
    shortcut: shortcuts.edit,
    disabledReason: canEdit ? undefined : (readOnlyReason ?? t("counter.disabled.bookingClosed")),
    onSelect: edit,
  };
  const contractEntry: ReservationMenuEntry = {
    id: "download-contract",
    icon: <Download />,
    label: t("actions.downloadContract"),
    shortcut: showContract ? shortcuts.contract : undefined,
    disabledReason: showContract ? undefined : notOnYet,
    onSelect: downloadContract,
  };
  const transitionIcon =
    model.primary?.kind === "return" ? (
      <ArrowDownLeft />
    ) : model.primary?.kind === "mark-prepared" ? (
      <PackageCheck />
    ) : model.primary?.kind === "accept" || model.primary?.kind === "confirm-quote" ? (
      <Check />
    ) : (
      <ArrowUpRight />
    );
  const transitionEntry: ReservationMenuEntry | null =
    model.primary &&
    ["accept", "pickup", "return", "mark-prepared", "confirm-quote"].includes(model.primary.kind)
      ? {
          id: "transition",
          icon: transitionIcon,
          // The counter's own words: the menu, the panel and the phone bar say the same.
          label: model.primary.label,
          shortcut: shortcuts.transition,
          disabledReason: readOnlyReason,
          onSelect: runPrimary,
        }
      : model.phase === "confirmed-ahead"
        ? {
            id: "transition",
            icon: <ArrowUpRight />,
            label: t("counter.menu.markPickedUpNow"),
            disabledReason: readOnlyReason,
            onSelect: transitions.pickupIntent,
          }
        : null;
  const buildMenu = (phone: boolean): ReservationMenuGroup[] => [
    {
      id: "main",
      entries: [
        ...(phone ? [editEntry, contractEntry] : []),
        ...(transitionEntry ? [transitionEntry] : []),
        {
          id: "record-payment",
          icon: <Wallet />,
          label: t("payment.recordPayment"),
          shortcut: shortcuts.recordPayment,
          disabledReason: readOnlyReason,
          onSelect: () => recordPayment(),
        },
        {
          // The link goes by e-mail, by SMS or copied: no address is needed.
          id: "request-payment",
          icon: <Send />,
          label: t("counter.money.requestLink"),
          disabledReason: readOnlyReason ?? noStripe,
          onSelect: () => requestPaymentAction("requestPayment"),
        },
        ...(phone ? [] : [editEntry]),
      ],
    },
    {
      id: "contract",
      entries: [
        ...(phone ? [] : [contractEntry]),
        {
          id: "sign-in-store",
          icon: <FileSignature />,
          label: t("contract.signInStore"),
          disabledReason:
            readOnlyReason ??
            (contractSigned
              ? t("counter.disabled.alreadySigned")
              : signable
                ? undefined
                : t("counter.disabled.bookingClosed")),
          onSelect: transitions.openSignInStore,
        },
        {
          id: "send-signature",
          icon: <Send />,
          label: t("contract.sendSignatureLink"),
          disabledReason:
            readOnlyReason ??
            (contractSigned
              ? t("counter.disabled.alreadySigned")
              : (noEmail ?? (signable ? undefined : t("counter.disabled.bookingClosed")))),
          onSelect: () => void transitions.sendSignatureLink(),
        },
        ...(status === "ongoing"
          ? [
              {
                id: "partial-return",
                icon: <Undo2 />,
                label: t("partialReturn.action"),
                disabledReason:
                  readOnlyReason ??
                  (returnsInPart ? undefined : t("counter.disabled.nothingInPart")),
                onSelect: () => setPartialReturnOpen(true),
              },
            ]
          : []),
      ],
    },
    {
      id: "customer",
      entries: [
        {
          id: "send-email",
          icon: <Mail />,
          label: t("actions.sendEmail"),
          disabledReason: readOnlyReason ?? noEmail,
          onSelect: () => setEmailOpen(true),
        },
        // The access link signs in without an address: a phone customer gets it too.
        {
          id: "view-as-customer",
          icon: <Eye />,
          label: t("actions.viewAsCustomer"),
          disabledReason: accessLink.isGeneratingLink ? tCommon("loading") : undefined,
          onSelect: () => void accessLink.viewAsCustomer(),
        },
        {
          id: "copy-link",
          icon: <Link2 />,
          label: t("actions.copyLink"),
          // One link at a time: repeated clicks while it is made ask for nothing more.
          disabledReason: accessLink.isGeneratingLink ? tCommon("loading") : undefined,
          onSelect: () => void accessLink.copyLink(),
        },
      ],
    },
    {
      id: "deposit",
      submenu: {
        icon: <ShieldCheck />,
        label: t("payment.deposit"),
        entries: [
          {
            id: "record-deposit",
            icon: <Wallet />,
            label: t("counter.action.recordDeposit"),
            disabledReason:
              readOnlyReason ?? (depositAmount <= 0 ? t("counter.disabled.noDeposit") : undefined),
            onSelect: () => recordPayment({ kind: "deposit" }),
          },
          {
            id: "return-deposit",
            icon: <ArrowDownLeft />,
            label: t("payment.returnDeposit"),
            disabledReason:
              readOnlyReason ??
              // Up to what is held, damages declared or not (prod and server rule).
              (depositTotals.held > 0 ? undefined : t("counter.disabled.nothingHeld")),
            onSelect: () => requestPaymentAction("depositReturn"),
          },
          {
            id: "create-hold",
            icon: <CreditCard />,
            label: t("deposit.createHold"),
            disabledReason:
              readOnlyReason ??
              noStripe ??
              (depositAmount <= 0
                ? t("counter.disabled.noDeposit")
                : hasLiveHold
                  ? t("counter.disabled.holdLive")
                  : !reservation.stripePaymentMethodId
                    ? t("counter.disabled.noCard")
                    : undefined),
            onSelect: () => requestPaymentAction("createHold"),
          },
          {
            id: "capture-hold",
            icon: <ShieldAlert />,
            label: t("deposit.capture"),
            disabledReason:
              readOnlyReason ?? (hasLiveHold ? undefined : t("counter.disabled.noHold")),
            onSelect: () => requestPaymentAction("captureHold"),
          },
          {
            id: "release-hold",
            icon: <Undo2 />,
            label: t("counter.primary.releaseHold"),
            disabledReason:
              readOnlyReason ?? (hasLiveHold ? undefined : t("counter.disabled.noHold")),
            onSelect: () => requestPaymentAction("releaseHold"),
          },
          {
            id: "record-damage",
            icon: <ShieldAlert />,
            label: t("payment.recordDamage"),
            // During or after the rental, and on a booking called off that still holds
            // a deposit (prod).
            disabledReason:
              readOnlyReason ??
              (collectsMoney || depositTotals.held > 0
                ? undefined
                : t("counter.disabled.nothingHeld")),
            onSelect: () => requestPaymentAction("damage"),
          },
        ],
      },
    },
    {
      id: "papers",
      entries: [
        {
          id: "billing",
          icon: <Building2 />,
          label: t("billing.edit"),
          disabledReason: readOnlyReason,
          onSelect: () => setBillingOpen(true),
        },
        {
          id: "print-preparation-sheet",
          icon: <Printer />,
          label: t("counter.menu.printPreparationSheet"),
          href: `/dashboard/reservations/${reservationId}/preparation-sheet`,
          onSelect: openPreparationSheet,
        },
        {
          id: "generate-invoice",
          icon: <ReceiptText />,
          label: t("invoiceDocuments.generate"),
          disabledReason:
            readOnlyReason ??
            (canGenerateInvoice ? undefined : t("counter.disabled.nothingToInvoice")),
          onSelect: transitions.generateInvoice,
        },
        {
          id: "archive",
          icon: <Archive />,
          label: t("archive.action"),
          disabledReason:
            readOnlyReason ?? (archiveBlockers ? undefined : t("counter.disabled.notArchivable")),
          onSelect: () => setArchiveOpen(true),
        },
      ],
    },
    {
      id: "end",
      entries: finished
        ? []
        : [
            // While the customer pays online, the request is only cancelled, never
            // refused (prod): the payment would land on a refused booking.
            ...(status === "pending" && !hasOnlinePaymentPending
              ? [
                  {
                    id: "reject",
                    icon: <Ban />,
                    label: t("rejectRequest"),
                    destructive: true,
                    disabledReason: readOnlyReason,
                    onSelect: transitions.openReject,
                  },
                ]
              : []),
            {
              id: "cancel",
              icon: <XCircle />,
              label: t("cancelReservation"),
              destructive: true,
              disabledReason: readOnlyReason,
              onSelect: transitions.openCancel,
            },
          ],
    },
  ];
  // The archive takes a closed reservation not archived yet, by a member who may write.
  const archiveBlockers =
    writes && !reservation.archivedAt && isArchivableReservationStatus(status as never)
      ? (reservation.archiveBlockers ?? [])
      : undefined;

  // ── Phone bar ────────────────────────────────────────────────────────────
  const quick = getMobileReservationQuickActions({
    status,
    rentalRemaining: rentalDue,
    depositRemaining: transitions.pickup.deposit.done ? 0 : transitions.pickup.deposit.remaining,
    hasOnlinePaymentPending,
    canReturnInPart: returnsInPart,
  });
  // What the bar's transition really is, read from the counter (not the status).
  const quickStatusAction = model.primary ? BAR_ANALYTICS_ACTION[model.primary.kind] : null;
  const hasBar = writes && (Boolean(model.primary) || quick.showPaymentAction);
  // On a phone the bar is the useful one at the counter: it takes the tab bar's place.
  useHideMobileTabBar(hasBar);
  const quickViewKey = useRef<string | null>(null);
  useEffect(() => {
    const viewKey = `${status}:${quick.showPaymentAction}`;
    if (!isMobile || !hasBar || !quickStatusAction || quickViewKey.current === viewKey) return;
    quickViewKey.current = viewKey;
    captureReservationQuickActionsViewed({
      reservationId,
      reservationStatus: status,
      visibleActions: [
        ...(quick.showPaymentAction ? [reservationAnalyticsActions.recordPayment] : []),
        quickStatusAction,
      ],
      properties: { has_payment_action: quick.showPaymentAction, rental_remaining: rentalDue },
    });
  }, [
    hasBar,
    isMobile,
    quick.showPaymentAction,
    quickStatusAction,
    rentalDue,
    reservationId,
    status,
  ]);

  // ── Links that land on the payments ("View payment" in the inbox: #payment) ──
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === "#payment") setLedger({ open: true, focus: "payments" });
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);

  // ── A payment changes what the server read (the invoice it can generate) ──
  const paymentsKey = payments
    .map((payment: any) => `${payment.id}:${payment.status}:${payment.amount}`)
    .join("|");
  const seenPaymentsKey = useRef(paymentsKey);
  useEffect(() => {
    if (readOnly || seenPaymentsKey.current === paymentsKey) return;
    seenPaymentsKey.current = paymentsKey;
    router.refresh();
  }, [paymentsKey, readOnly, router]);

  // ── History ──────────────────────────────────────────────────────────────
  const activities = visibleActivity<any>(reservation.activity ?? [], preparationEnabled);
  // As the history lists them: a payment reported twice once.
  const shownActivities = withoutRepeatedPayments(
    [...activities].sort(
      (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    ),
  );
  const latest = shownActivities[0];
  const latestActor = shortName(latest?.user?.name);
  const lastLabel = latest
    ? (() => {
        const event = t.has(`activity.${latest.activityType}`)
          ? t(`activity.${latest.activityType}`)
          : t("history");
        const day = format.day(new Date(latest.createdAt));
        return latestActor
          ? t("counter.lastEvent", { event, name: latestActor, day })
          : t("counter.lastEventNoActor", { event, day });
      })()
    : null;

  // ── Layout ───────────────────────────────────────────────────────────────
  const asideRef = useRef<HTMLDivElement>(null);
  const asideFits = useFitsScrollport(asideRef, STICKY_GAP);
  const billing = resolveReservationBilling(reservation, reservation.customer);

  return (
    <ReservationPageProvider
      value={{
        reservation,
        readOnly,
        canWrite,
        currency,
        timezone: storeTimezone,
        now,
        format,
        model,
        figures,
        invoiceNumber,
        primaryPending,
        shortcuts,
        stripeConfigured,
        runPrimary,
        runSecondary: transitions.pickupIntent,
        run,
        recordPayment,
        requestPaymentLink: () => requestPaymentAction("requestPayment"),
        openLedger,
        scrollToSection,
      }}
    >
      <div className="@container/detail">
        <ReservationHeader
          reservationId={reservationId}
          reservationNumber={reservation.number}
          reservationSource={reservation.source}
          status={status}
          readOnly={readOnly}
          backHref={backHref}
          onBack={goBack}
          canEdit={canEdit}
          onEdit={edit}
          showContract={showContract}
          onDownloadContract={downloadContract}
          onPreviewEmail={onPreviewEmail}
          menuGroups={buildMenu(false)}
          phoneMenuGroups={buildMenu(true)}
          menuOpen={menuOpen}
          onMenuOpenChange={setMenuOpen}
          phoneMenuOpen={phoneMenuOpen}
          onPhoneMenuOpenChange={setPhoneMenuOpen}
          shortcuts={shortcuts}
        />

        {loadError ? <div className="mt-xl">{loadError}</div> : null}

        {reservation.archivedAt ? (
          <div className="mt-xl">
            <ReservationArchivedBanner
              reservationId={reservationId}
              archivedAt={reservation.archivedAt}
              storeTimezone={storeTimezone}
              canRestore={writes}
            />
          </div>
        ) : null}

        <div className="mt-l flex flex-col gap-xxl @min-[56rem]/detail:grid @min-[56rem]/detail:grid-cols-[minmax(0,1fr)_24rem] @min-[56rem]/detail:items-start @min-[56rem]/detail:gap-x-[calc(var(--space-xxl)*4/3)]">
          {/* Reading: when and where, who, the gear, the papers, the story. The
              sentence opens the column: the counter starts level with it. */}
          <div className="flex min-w-0 flex-col gap-xxl">
            {/* The customer opens a section of its own: no hairline above it. */}
            <div className="flex min-w-0 flex-col gap-xl [&>[data-reading-section]]:edge-t-none [&>[data-reading-section]]:pt-zero">
              <WhenSentence showStoreLocations={showStoreLocations} storeName={storeName} />
              <CustomerSection customerNote={customerNote} />
            </div>
            {/* Phone: the counter after the identity, its transition in the bottom bar. */}
            <div className="@min-[56rem]/detail:hidden">
              <ReservationCounterPanel phone lastLabel={lastLabel} />
            </div>
            <ItemsBlock
              reservation={reservation}
              readOnly={readOnly}
              writes={writes}
              status={status}
              currency={currency}
              rental={rental}
              startDate={startDate}
              endDate={endDate}
              storeTimezone={storeTimezone}
              initialItemDetails={initialItemDetails}
              unitEditorItemId={unitEditorItemId}
              onUnitEditorChange={setUnitEditorItemId}
              takenUnitIds={stockPreview?.unitConflicts.map((conflict) => conflict.unitId) ?? []}
              onCancelReturn={(entry, productName) => setReturnToCancel({ entry, productName })}
              onEditDetails={() => setItemDetailsOpen(true)}
              itemDetailsOpen={itemDetailsOpen}
              onItemDetailsClose={() => setItemDetailsOpen(false)}
              preparation={preparation}
              offerMarkPrepared={!counterMarksPrepared}
              onTogglePrepared={() => void transitions.togglePrepared()}
              preparationPending={transitions.isPreparing}
            />
            <ReservationDocumentsSection
              invoices={invoices}
              canGenerateInvoice={canGenerateInvoice}
              generateInCounter={status === "completed"}
              isGeneratingInvoice={transitions.isGeneratingInvoice}
              onGenerateInvoice={transitions.generateInvoice}
              departureInspection={departureInspection}
              returnInspection={returnInspection}
              inspectable={inspectable}
              inspectionMode={inspectionSettings.mode}
              onDownloadContract={downloadContract}
              onOpenPreparationSheet={openPreparationSheet}
              onEditNotes={() => setNotesOpen(true)}
              storeId={storeId}
            />
            <ReadingSection
              id="history"
              data-reservation-history
              title={
                <>
                  {t("history")}{" "}
                  <span className="font-regular text-muted-foreground">
                    · {t("counter.events", { count: shownActivities.length })}
                  </span>
                </>
              }
            >
              <ActivityTimelineV2
                activities={activities}
                payments={reservation.payments}
                refunds={reservation.refunds}
                reservationCreatedAt={reservation.createdAt}
                reservationSource={reservation.source}
                currency={currency}
                formatDay={format.day}
                onOpenPayments={readOnly ? undefined : () => openLedger("payments")}
                // Complete on the page; the landing demos open it on its toggle.
                initialVisibleCount={readOnly ? 3 : Number.POSITIVE_INFINITY}
              />
            </ReadingSection>
          </div>

          {/* The counter: in view while the reading scrolls, when it fits. */}
          <div
            ref={asideRef}
            className={cn(
              "hidden min-w-0 @min-[56rem]/detail:block",
              asideFits && "@min-[56rem]/detail:sticky",
            )}
            style={{ top: STICKY_GAP }}
          >
            <ReservationCounterPanel lastLabel={lastLabel} />
          </div>
        </div>

        {hasBar ? (
          // Room under the page for the bar, on a phone only.
          <div aria-hidden className="h-[calc(var(--space-xxl)*4)] @min-[40rem]/detail:hidden" />
        ) : null}
        {hasBar ? (
          <div
            data-phone-bar
            // Pills, and 24px at least under them: once Safari folds its
            // toolbar the bar meets the screen's rounded corners.
            className="fixed inset-x-0 bottom-0 z-30 edge-t-s border-border bg-background/95 px-xl pt-l pb-[calc(var(--space-l)+max(env(safe-area-inset-bottom,0px),var(--space-l)))] backdrop-blur @min-[40rem]/detail:hidden"
          >
            {/* Two buttons at most, side by side: money owed, then the transition. */}
            <div className="flex gap-s">
              {quick.paymentAction ? (
                <Button
                  variant="outline"
                  size="lg"
                  touch="lg"
                  data-attr="reservation-detail.quick-record-payment"
                  className="corner-full in-[.theme-lagon]:corner-full tabular-nums"
                  onClick={() => {
                    captureReservationQuickActionClicked({
                      reservationId,
                      reservationStatus: status,
                      action: reservationAnalyticsActions.recordPayment,
                      slot: "primary",
                      properties: { rental_remaining: rentalDue },
                    });
                    const action = quick.paymentAction;
                    // No method named on the button: the store's default one.
                    if (action) recordPayment({ kind: action.kind, amount: action.amount });
                  }}
                >
                  <Wallet data-slot="icon" />
                  {format.money(quick.paymentAction.amount)}
                </Button>
              ) : quick.showPartialReturnAction ? (
                <Button
                  variant="outline"
                  size="lg"
                  touch="lg"
                  data-attr="reservation-detail.quick-partial-return"
                  className="corner-full in-[.theme-lagon]:corner-full"
                  onClick={() => {
                    captureReservationQuickActionClicked({
                      reservationId,
                      reservationStatus: status,
                      action: reservationAnalyticsActions.confirmReturn,
                      slot: "secondary",
                      properties: { partial: true },
                    });
                    setPartialReturnOpen(true);
                  }}
                >
                  {t("partialReturn.action")}
                </Button>
              ) : null}
              {model.primary ? (
                <div className="min-w-0 flex-1">
                  <PrimaryTransition
                    size="lg"
                    inBar
                    // The partial return is its own button beside it: not twice.
                    without={quick.showPartialReturnAction ? ["partial-return"] : []}
                    onBeforeMain={() => {
                      if (!quickStatusAction) return;
                      captureReservationQuickActionClicked({
                        reservationId,
                        reservationStatus: status,
                        action: quickStatusAction,
                        slot: quick.showPaymentAction ? "secondary" : "primary",
                        properties: { rental_remaining: rentalDue },
                      });
                    }}
                  />
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {transitions.dialogs}

      {/* The payments and their dialogs, mounted with the page: the counter,
          the menu and the bar open them; the panel shows the ledger. */}
      <UnifiedPaymentSection
        lateFee={lateFee}
        ledgerOpen={ledger.open}
        ledgerFocus={ledger.focus}
        onLedgerOpenChange={(open, focus) =>
          setLedger((current) => ({ open, focus: focus ?? current.focus }))
        }
        ledgerTop={
          reservation.depositReturn ? (
            <div className="*:data-[slot=card]:bg-transparent! *:data-[slot=card]:shadow-none! *:data-[slot=card]:corner-zero! *:data-[slot=card]:[--card-padding:0px]">
              <DepositReturnFollowUpCard
                followUp={reservation.depositReturn}
                timezone={storeTimezone}
              />
            </div>
          ) : null
        }
        readOnly={readOnly || !canWrite}
        // Every member watches a refund settle, writing or not; the landing demos do not.
        watchPendingRefunds={!readOnly}
        recordShortcut={writes ? shortcuts.recordPayment : undefined}
        reservationId={reservationId}
        reservationNumber={reservation.number}
        depositAmount={reservation.depositAmount}
        totalAmount={reservation.totalAmount}
        payments={reservation.payments}
        refunds={reservation.refunds}
        disputes={reservation.disputes}
        stripeAccess={stripeAccess}
        status={status}
        currency={currency}
        depositStatus={reservation.depositStatus}
        depositAuthorizationExpiresAt={toDate(reservation.depositAuthorizationExpiresAt)}
        stripePaymentMethodId={reservation.stripePaymentMethodId}
        customer={{
          firstName: customer?.firstName ?? "",
          lastName: customer?.lastName ?? "",
          email: customer?.email ?? "",
          phone: customer?.phone,
        }}
        stripeConfigured={stripeConfigured}
        defaultPaymentMethod={defaultPaymentMethod}
        paymentAction={paymentAction}
        onPaymentActionClosed={handlePaymentActionClosed}
      />

      {!readOnly && customer ? (
        <SendEmailModal
          open={emailOpen}
          onOpenChange={setEmailOpen}
          reservationId={reservationId}
          reservationNumber={reservation.number}
          customer={{
            id: customer.id,
            firstName: customer.firstName,
            lastName: customer.lastName,
            email: customer.email,
          }}
          status={status as never}
          isFullyPaid={
            rentalDue <= 0 && (depositAmount === 0 || depositTotals.collected >= depositAmount)
          }
          sentEmails={reservation.sentEmails ?? []}
        />
      ) : null}
      {archiveBlockers ? (
        <ReservationArchiveDialog
          open={archiveOpen}
          onOpenChange={setArchiveOpen}
          reservationId={reservationId}
          blockers={archiveBlockers}
        />
      ) : null}
      {billingOpen ? (
        <ReservationBillingDialog
          reservationId={reservationId}
          billing={billing}
          onClose={() => setBillingOpen(false)}
        />
      ) : null}
      {notesOpen ? (
        <ReservationNotesDialog
          reservationId={reservationId}
          initialNotes={reservation.internalNotes ?? ""}
          onClose={() => setNotesOpen(false)}
        />
      ) : null}
      {partialReturnOpen ? (
        <PartialReturnDialog
          reservationId={reservationId}
          endDate={endDate}
          items={items}
          emailEnabled={partialReturnEmailEnabled}
          maintenanceAllowed={partialReturnMaintenanceAllowed}
          customerEmail={customer?.email ?? null}
          customerName={customerName}
          depositHeld={Number(reservation.depositAmount) > 0}
          currency={currency}
          hasLateFeeRule={lateFee !== null}
          onClose={() => setPartialReturnOpen(false)}
        />
      ) : null}
      {returnToCancel ? (
        <CancelReturnDialog
          reservationId={reservationId}
          entry={returnToCancel.entry}
          productName={returnToCancel.productName}
          endDate={endDate}
          currency={currency}
          lateFees={lateFeesUndoneBy(
            returnToCancel.entry,
            items.flatMap((item: { returns?: ReservationReturn[] }) => item.returns ?? []),
            lateFee,
            new Set(
              items
                .map(lineReturnState)
                .filter((line: LineReturnState) => line.returnable)
                .map((line: LineReturnState) => line.id),
            ),
          )}
          onClose={() => setReturnToCancel(null)}
        />
      ) : null}
    </ReservationPageProvider>
  );
}

/** The phone bar's transition, as its analytics names it; none for the rest. */
const BAR_ANALYTICS_ACTION: Record<CounterPrimaryKind, ReservationAnalyticsAction | null> = {
  accept: reservationAnalyticsActions.acceptRequest,
  "confirm-quote": reservationAnalyticsActions.acceptRequest,
  pickup: reservationAnalyticsActions.markPickedUp,
  return: reservationAnalyticsActions.confirmReturn,
  "give-back-deposit": reservationAnalyticsActions.returnDeposit,
  "release-hold": reservationAnalyticsActions.releaseDepositHold,
  "cash-balance": reservationAnalyticsActions.recordPayment,
  // Opens the payments on the late fees; what is done there is counted there.
  "late-fee": null,
  "mark-prepared": null,
  "generate-invoice": null,
  refund: null,
};

const toStockLine = (shortfall: Parameters<typeof describeShortfallLine>[0]) => ({
  label: describeShortfallLine(shortfall),
  requested: shortfall.requested,
  available: shortfall.available,
});

/** The Items section with its live details, its unit editors and the preparation's state. */
function ItemsBlock({
  reservation,
  readOnly,
  writes,
  status,
  currency,
  rental,
  startDate,
  endDate,
  storeTimezone,
  initialItemDetails,
  unitEditorItemId,
  onUnitEditorChange,
  takenUnitIds,
  onCancelReturn,
  onEditDetails,
  itemDetailsOpen,
  onItemDetailsClose,
  preparation,
  offerMarkPrepared,
  onTogglePrepared,
  preparationPending,
}: {
  reservation: ReservationLike;
  readOnly: boolean;
  writes: boolean;
  status: string;
  currency: string;
  rental: number;
  startDate: Date;
  endDate: Date;
  storeTimezone?: string;
  initialItemDetails?: ReservationItemDetailsView[];
  unitEditorItemId: string | null;
  onUnitEditorChange: (itemId: string | null) => void;
  /** Units another booking now holds over these dates: flagged in the editor. */
  takenUnitIds: string[];
  onCancelReturn: (entry: ReservationReturn, productName: string) => void;
  onEditDetails: () => void;
  itemDetailsOpen: boolean;
  onItemDetailsClose: () => void;
  preparation: { preparedAt: Date | null; preparedByName: string | null } | null;
  /** The counter does not show its own "Mark ready" (folded under "+N more"): the row does. */
  offerMarkPrepared: boolean;
  onTogglePrepared: () => void;
  preparationPending: boolean;
}) {
  const t = useTranslations("dashboard.reservations");
  const queryClient = useQueryClient();
  // The units a line may take load on the pencil's hover or focus, before the
  // press: the selector opens on them instead of a spinner.
  const prefetchUnits = (reservationItemId: string) =>
    void queryClient.prefetchQuery({
      ...orpc.dashboard.reservations.getAvailableUnitsForItem.queryOptions({
        input: { reservationItemId },
      }),
      staleTime: 30_000,
    });
  const {
    data: details,
    isError: detailsFailed,
    refetch: refetchDetails,
    isRefetching: detailsRefetching,
  } = useQuery({
    ...orpc.dashboard.reservationDetails.itemDetails.queryOptions({
      input: { reservationId: reservation.id },
    }),
    // Landing demos read no session: no details to read.
    enabled: !readOnly,
    initialData: initialItemDetails ? { items: initialItemDetails } : undefined,
  });
  const lines = details?.items ?? [];
  const durationHoursTotal = Math.floor((endDate.getTime() - startDate.getTime()) / 3_600_000);
  const insuredProductIds = new Set<string>(
    Array.isArray(reservation.insuredProductIds)
      ? reservation.insuredProductIds.filter(
          (productId: unknown): productId is string =>
            typeof productId === "string" && productId.trim().length > 0,
        )
      : [],
  );
  const preparedBy = shortName(preparation?.preparedByName);
  const shownPreparation = preparation && status === "confirmed";
  // When it was marked ready, as prod said it: « prête, Malo · 17 déc. 14:32 ».
  const { format } = useReservationPage();

  return (
    <>
      <ReservationItemsCard
        reservation={reservation}
        startDate={startDate}
        endDate={endDate}
        durationDays={Math.floor(durationHoursTotal / 24)}
        durationHours={durationHoursTotal % 24}
        currency={currency}
        rental={rental}
        insuredProductIds={insuredProductIds}
        itemDetails={lines}
        unitEditorItemId={unitEditorItemId}
        onUnitEditorChange={onUnitEditorChange}
        onUnitEditorIntent={writes ? prefetchUnits : undefined}
        headerAction={
          // The rental details load after the page: when they could not, say
          // so beside the title, with a way to try again.
          detailsFailed && !details ? (
            <span className="flex items-center gap-s text-body-s text-muted-foreground">
              <AlertCircle aria-hidden className="size-3.5 shrink-0 text-warning-ink" />
              {t("counter.items.detailsError")}
              <Button
                variant="ghost"
                size="sm"
                className="-me-m"
                isPending={detailsRefetching}
                onClick={() => void refetchDetails()}
              >
                {t("counter.items.detailsRetry")}
              </Button>
            </span>
          ) : lines.length > 0 && writes ? (
            <Button
              variant="ghost"
              size="sm"
              className="-me-m"
              data-attr="reservation-detail.item-details-edit"
              onClick={onEditDetails}
            >
              <Pencil data-slot="icon" />
              {t("counter.items.editDetails")}
            </Button>
          ) : null
        }
        renderUnitAssignment={(item) =>
          writes && item.product?.trackUnits ? (
            <UnitAssignmentSelector
              reservationId={reservation.id}
              reservationItemId={item.id}
              quantity={item.quantity}
              trackUnits={item.product.trackUnits}
              takenUnitIds={takenUnitIds}
              initialAssignedUnitIds={
                item.assignedUnits?.flatMap((unit) =>
                  unit.productUnitId ? [unit.productUnitId] : [],
                ) ?? []
              }
              lineAttributes={describeLineAttributes({
                selectedAttributes:
                  item.selectedAttributes || item.productSnapshot?.selectedAttributes,
                combinationKey: item.combinationKey,
                axes: item.product.bookingAttributeAxes,
                trackUnits: item.product.trackUnits,
              })}
            />
          ) : null
        }
        renderLineReturns={(item) => (
          <ReservationLineReturns
            returns={item.returns ?? []}
            storeTimezone={storeTimezone}
            onCancel={
              writes && status === "ongoing"
                ? (entry) => onCancelReturn(entry, lineName(item as never))
                : undefined
            }
          />
        )}
        footer={
          shownPreparation ? (
            // The state, and its undo once ready; the mark itself is the counter's.
            <div className="flex items-center gap-m edge-t-s border-border py-l">
              <PreparationIcon prepared={Boolean(preparation.preparedAt)} />
              <span className="min-w-0 flex-1 text-body-m">
                {t("counter.items.preparation")}
                <span className="text-muted-foreground">
                  {" · "}
                  {preparation.preparedAt
                    ? `${
                        preparedBy
                          ? t("counter.items.readyBy", { name: preparedBy })
                          : t("counter.items.ready")
                      } · ${format.dateTime(preparation.preparedAt)}`
                    : t("counter.items.notPrepared")}
                </span>
              </span>
              {preparation.preparedAt && writes ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="-me-m"
                  isPending={preparationPending}
                  data-attr="reservation-detail.preparation-undo"
                  onClick={onTogglePrepared}
                >
                  {t("counter.items.undo")}
                </Button>
              ) : writes && offerMarkPrepared ? (
                // Only where the counter folds its points: a phone lists them all.
                <Button
                  variant="outline"
                  size="sm"
                  className={cn(IN_CARD_BUTTON, "hidden @min-[56rem]/detail:inline-flex")}
                  isPending={preparationPending}
                  data-attr="reservation-detail.preparation-mark-ready"
                  onClick={onTogglePrepared}
                >
                  {t("counter.action.markReady")}
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />
      {itemDetailsOpen && lines.length > 0 ? (
        <ReservationItemDetailsSheet
          reservationId={reservation.id}
          lines={lines}
          onClose={onItemDetailsClose}
        />
      ) : null}
    </>
  );
}

const PreparationIcon = ({ prepared }: { prepared: boolean }) =>
  prepared ? (
    <PackageCheck aria-hidden className="size-4 shrink-0 text-success" />
  ) : (
    <PackageOpen aria-hidden className="size-4 shrink-0 text-muted-foreground" />
  );

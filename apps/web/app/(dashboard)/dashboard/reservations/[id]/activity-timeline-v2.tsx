"use client";

import { type ReactNode, useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowDownRight,
  ArrowUpRight,
  Ban,
  Banknote,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardPen,
  ClipboardX,
  Clock,
  CreditCard,
  FileCheck2,
  FileText,
  Globe,
  Hourglass,
  Link,
  type LucideIcon,
  PackageCheck,
  PackageMinus,
  PackageX,
  Pencil,
  PenLine,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  ShieldX,
  Timer,
  Undo2,
  UserPlus,
  XCircle,
} from "lucide-react";

import { Button } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";
import { PREPARATION_CLEARED_REASONS } from "@louez/api/contracts/reservations";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { useLateFeeWords } from "@/hooks/use-late-fee-words";
import { formatStoreDate } from "@/lib/utils/store-date";
import { useStoreTimezone } from "@/contexts/store-context";
import {
  showsOverbookedBadge,
  showsTurnoverBufferOverriddenBadge,
} from "./utils/capacity-verdict-badge";
import { readPaymentRow } from "@/lib/reservations/util.payment-status";
import { formatPaymentFailureDescription } from "./utils/payment-failure-description";
import {
  type ActivityIconTone,
  getActivityIconTone,
  getPaymentActivityDisplay,
  lateFeeActivityView,
  type PaymentActivityTone,
  withoutRepeatedPayments,
} from "./util.activity-timeline";
import {
  type RefundActivityContext,
  refundActivityTitleKey,
  refundActivityView,
} from "./utils/refund-activity";
import { deliveryFeeActivityView } from "./util.delivery-fee-activity";
import { partialReturnActivityView } from "./util.partial-return-activity";
import { lateFeeWaiveReasonOf } from "./util.return-late-fee";

type ActivityType =
  | "created"
  | "confirmed"
  | "rejected"
  | "cancelled"
  | "picked_up"
  | "returned"
  | "note_updated"
  | "payment_added"
  | "payment_updated"
  | "payment_received"
  | "payment_initiated"
  | "payment_failed"
  | "payment_expired"
  | "deposit_authorized"
  | "deposit_captured"
  | "deposit_released"
  | "deposit_failed"
  | "access_link_sent"
  | "modified"
  // Inspection events
  | "inspection_departure_started"
  | "inspection_departure_completed"
  | "inspection_return_started"
  | "inspection_return_completed"
  | "inspection_damage_detected"
  | "inspection_signed"
  | "quote_accepted"
  | "quote_declined"
  | "contract_signed"
  | "archived"
  | "restored"
  | "partial_return"
  | "partial_return_cancelled"
  | "prepared"
  | "preparation_cleared"
  | "inspection_reopened"
  // Late fees
  | "late_fee_applied"
  | "late_fee_adjusted"
  | "late_fee_waived";

// Done by the customer themselves when no staff member is attached to the activity.
const CUSTOMER_ACTIVITY_TYPES = new Set<ActivityType>([
  "payment_received",
  "payment_initiated",
  "payment_failed",
  "payment_expired",
  "contract_signed",
]);

interface Activity {
  id: string;
  activityType: ActivityType;
  description: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
  user: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  } | null;
}

interface ActivityTimelinePayment {
  id?: string;
  type: string;
  method: string;
  status: string;
  paidAt: Date | string | null;
  amount: string | number;
  currency?: string | null;
  stripePaymentIntentId?: string | null;
  stripeCheckoutSessionId?: string | null;
  stripeRefundId?: string | null;
  refundOfPaymentId?: string | null;
}

interface ActivityTimelineV2Props {
  activities: Activity[];
  payments?: ActivityTimelinePayment[];
  /** The refunds asked through Louez (`reservation.refunds`): Stripe's word, who approved. */
  refunds?: RefundActivityContext["refunds"];
  reservationCreatedAt: Date;
  reservationSource: string | null;
  currency?: string;
  /** The latest events only, the rest behind « Show all » (the landing demos). */
  initialVisibleCount?: number;
  /** A day's heading ("today", "Fri 11 Dec"): the counter's own words when given. */
  formatDay?: (date: Date) => string;
  /** An amount opens the payments (the reservation page's panel). */
  onOpenPayments?: () => void;
}

const PAYMENT_AMOUNT_ACTIVITY_TYPES = new Set<ActivityType>([
  "payment_added",
  "payment_updated",
  "payment_received",
  "payment_initiated",
  "payment_failed",
  "payment_expired",
  "deposit_authorized",
  "deposit_captured",
  "deposit_released",
  "deposit_failed",
  "late_fee_applied",
  "late_fee_adjusted",
]);

/** Each event's icon, in front of its title. */
const ACTIVITY_ICON: Record<ActivityType, LucideIcon> = {
  created: Plus,
  confirmed: CheckCircle,
  rejected: XCircle,
  cancelled: Ban,
  picked_up: ArrowUpRight,
  returned: ArrowDownRight,
  note_updated: FileText,
  payment_added: CreditCard,
  payment_updated: CreditCard,
  payment_received: CreditCard,
  payment_initiated: Hourglass,
  payment_failed: AlertCircle,
  payment_expired: Clock,
  deposit_authorized: ShieldCheck,
  deposit_captured: Banknote,
  deposit_released: ShieldCheck,
  deposit_failed: ShieldX,
  access_link_sent: Link,
  modified: Pencil,
  inspection_departure_started: ClipboardCheck,
  inspection_departure_completed: ClipboardCheck,
  inspection_return_started: ClipboardCheck,
  inspection_return_completed: ClipboardCheck,
  inspection_damage_detected: ClipboardX,
  inspection_signed: PenLine,
  quote_accepted: CheckCircle,
  quote_declined: XCircle,
  contract_signed: FileCheck2,
  archived: Archive,
  restored: ArchiveRestore,
  partial_return: PackageMinus,
  partial_return_cancelled: Undo2,
  prepared: PackageCheck,
  preparation_cleared: PackageX,
  inspection_reopened: ClipboardPen,
  late_fee_applied: Timer,
  late_fee_adjusted: Timer,
  late_fee_waived: Timer,
};

/** The icon's ink carries what the event means; the title stays in the text's own ink. */
const ICON_TONE = {
  success: "text-success",
  destructive: "text-destructive",
  warning: "text-warning-ink",
  info: "text-info-ink",
  muted: "text-muted-foreground",
} as const satisfies Record<ActivityIconTone, string>;

/** Arrows fill less of their box than the other icons: drawn a little larger to match. */
const OPTICALLY_SMALL = new Set<LucideIcon>([ArrowUpRight, ArrowDownRight]);

/**
 * The line under a title: each item after the first opens with a dot, in the gap
 * before it. An item that wraps to the start of a line has its dot clipped away;
 * 2px of room keep the amount's focus ring.
 */
const META_LINE =
  "flex min-w-0 flex-wrap items-baseline gap-x-l overflow-x-clip -mx-[2px] px-[2px] text-body-m";
const META_ITEM =
  "relative text-body-s text-muted-foreground before:absolute before:start-[calc(var(--space-l)*-1)] before:w-[var(--space-l)] before:text-center before:text-muted-foreground before:content-['·']";

/** A creation's icon, by where the reservation came from. */
const sourceIcon = (source: string | undefined): LucideIcon =>
  source === "manual" ? UserPlus : source === "phone" ? Phone : Globe;

/**
 * The icon on the title's first line (one body-m line high), the title's text
 * and everything under it in the next column: details line up with the title.
 */
function EventLine({
  icon: Icon,
  tone,
  children,
}: {
  icon: LucideIcon;
  tone: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 gap-x-s">
      <span aria-hidden className="flex h-[1lh] shrink-0 items-center text-body-m">
        <Icon className={cn("size-3.5", OPTICALLY_SMALL.has(Icon) && "scale-125", tone)} />
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Louez's own messages, folded under the day they happened ("+2 automatic"). */
const AUTOMATIC_TYPES = new Set<ActivityType>([
  "access_link_sent",
  "payment_initiated",
  "payment_expired",
]);

/** The amount's ink: money in is green, money given back or not settled stays muted. */
const AMOUNT_TONE = {
  in: "text-success",
  out: "text-muted-foreground",
  neutral: "text-muted-foreground",
  pending: "text-muted-foreground",
  failed: "text-muted-foreground line-through",
  request: "text-muted-foreground",
} as const satisfies Record<PaymentActivityTone, string>;

const REFUND_TONE = {
  done: { tone: AMOUNT_TONE.out, sign: "-" },
  issued: { tone: AMOUNT_TONE.pending, sign: "-" },
  processing: { tone: AMOUNT_TONE.pending, sign: "-" },
  failed: { tone: AMOUNT_TONE.failed, sign: "" },
} as const;

/** "Malo Tanguy" → "Malo T.", as the counter names people. */
const shortPersonName = (name: string | null | undefined, email?: string) => {
  const parts = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0) return email ?? null;
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
};

const dayKey = (date: Date, timeZone: string | undefined) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

/**
 * The reservation's history, as the counter page reads it: complete, newest
 * first, grouped by day in the store's time zone, one line per event (its
 * time, what happened, the money, who), the automatic messages folded per day.
 */
export function ActivityTimelineV2({
  activities,
  payments = [],
  refunds = [],
  reservationCreatedAt,
  reservationSource,
  currency = "EUR",
  initialVisibleCount = Number.POSITIVE_INFINITY,
  formatDay,
  onOpenPayments,
}: ActivityTimelineV2Props) {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const tPages = useTranslations("dashboard.aiAssistant.pages");
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  const [isExpanded, setIsExpanded] = useState(false);
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({});
  const [expandedTechnicalDetails, setExpandedTechnicalDetails] = useState<Record<string, boolean>>(
    {},
  );

  // Sort activities by date (most recent first)
  const sortedActivities = [...activities].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  // An online payment reported twice is one payment: told once.
  const dedupedActivities = withoutRepeatedPayments(sortedActivities);
  const seenStripeSuccess = new Set<string>();
  for (const activity of dedupedActivities) {
    if (activity.activityType !== "payment_received" || activity.metadata?.method !== "stripe")
      continue;
    for (const id of [activity.metadata?.paymentIntentId, activity.metadata?.checkoutSessionId]) {
      if (typeof id === "string" && id) seenStripeSuccess.add(id);
    }
  }

  // Build synthetic "payment_received" events from completed Stripe payments when
  // historical activity is missing (legacy data or webhook race edge-cases).
  const syntheticPaymentReceivedActivities: Activity[] = [];

  for (const [index, payment] of payments.entries()) {
    if (payment.method !== "stripe" || payment.status !== "completed") continue;
    if (payment.type !== "rental" || !payment.paidAt) continue;
    // Money received, never a refund: the reader the payment card uses.
    if (readPaymentRow(payment).kind !== "receipt") continue;

    const paymentIntentId = payment.stripePaymentIntentId || undefined;
    const checkoutSessionId = payment.stripeCheckoutSessionId || undefined;

    // We only synthesize when we can correlate to Stripe IDs.
    if (!paymentIntentId && !checkoutSessionId) continue;

    const alreadyLogged =
      (paymentIntentId && seenStripeSuccess.has(paymentIntentId)) ||
      (checkoutSessionId && seenStripeSuccess.has(checkoutSessionId));

    if (alreadyLogged) continue;

    const paidAt = new Date(payment.paidAt);
    if (Number.isNaN(paidAt.getTime())) continue;

    const amount =
      typeof payment.amount === "number"
        ? payment.amount
        : typeof payment.amount === "string"
          ? parseFloat(payment.amount)
          : NaN;

    syntheticPaymentReceivedActivities.push({
      id: `synthetic_payment_received_${paymentIntentId || checkoutSessionId || index}_${paidAt.getTime()}`,
      activityType: "payment_received",
      description: null,
      metadata: {
        paymentIntentId: paymentIntentId ?? null,
        checkoutSessionId: checkoutSessionId ?? null,
        amount: Number.isFinite(amount) ? amount : null,
        currency: payment.currency || "EUR",
        method: "stripe",
        type: "rental",
        source: "synthetic_from_payments",
      },
      createdAt: paidAt,
      user: null,
    });

    if (paymentIntentId) seenStripeSuccess.add(paymentIntentId);
    if (checkoutSessionId) seenStripeSuccess.add(checkoutSessionId);
  }

  // A payment rebuilt from the payments may repeat an older report without Stripe's ids.
  const timelineActivities = withoutRepeatedPayments(
    [...dedupedActivities, ...syntheticPaymentReceivedActivities].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    ),
  );

  // Find the creation activity to get source info
  const createdActivity = activities.find((a) => a.activityType === "created");
  const isManualCreation =
    reservationSource === "manual" || createdActivity?.metadata?.source === "manual";
  const fallbackSource =
    reservationSource === "phone" ? "phone" : isManualCreation ? "manual" : "online";

  const visibleActivities = isExpanded
    ? timelineActivities
    : timelineActivities.slice(0, initialVisibleCount);
  const hasMoreActivities = timelineActivities.length > initialVisibleCount;

  const toggleTechnicalDetail = (activityId: string) => {
    setExpandedTechnicalDetails((prev) => ({
      ...prev,
      [activityId]: !prev[activityId],
    }));
  };

  const { late } = useLateFeeWords(currency);
  const time = (date: Date) => formatStoreDate(date, timezone, "TIME_ONLY", formatLocale);
  const dayLabel = (date: Date) =>
    formatDay ? formatDay(date) : formatStoreDate(date, timezone, "WEEKDAY_DATE", formatLocale);
  const sourceWord = (source: string | undefined) =>
    source === "phone"
      ? tPages("voice.title")
      : source === "manual"
        ? t("sourceManual")
        : source
          ? t("sourceOnline")
          : null;

  /** The amount of an event, as the payments read it: a link to them when the page has them. */
  const renderAmount = (text: string, tone: string) =>
    onOpenPayments ? (
      <button
        type="button"
        data-attr="reservation-detail.history-amount"
        onClick={onOpenPayments}
        className={cn(
          "corner-xs font-medium tabular-nums underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring",
          tone,
        )}
      >
        {text}
      </button>
    ) : (
      <span className={cn("font-medium tabular-nums", tone)}>{text}</span>
    );

  const renderActivityItem = (activity: Activity) => {
    const isCreationEvent = activity.activityType === "created";
    // A reservation the voice agent took says so, even when an older creation
    // event recorded it as "online".
    const activitySource = isCreationEvent
      ? reservationSource === "phone"
        ? "phone"
        : (activity.metadata?.source as string) || reservationSource || undefined
      : undefined;
    // A capacity verdict: the booking was created, edited or confirmed over the stock.
    const isOverbooked = showsOverbookedBadge(activity);
    // Confirmed past the turnover buffer, on purpose.
    const isPastTurnoverBuffer = showsTurnoverBufferOverriddenBadge(activity);

    const paymentDisplay = getPaymentActivityDisplay(activity.activityType, activity.metadata);
    const paymentAmount = paymentDisplay.amount;
    const paymentCurrency =
      typeof activity.metadata?.currency === "string" ? activity.metadata.currency : currency;
    const isStripePayment = activity.metadata?.method === "stripe";
    const isPaymentRequest = activity.metadata?.isPaymentRequest === true;
    const contractSignatureMethod =
      activity.activityType === "contract_signed" && typeof activity.metadata?.method === "string"
        ? activity.metadata.method
        : null;
    const contractSignerName =
      activity.activityType === "contract_signed" &&
      typeof activity.metadata?.signerName === "string"
        ? activity.metadata.signerName
        : null;
    // The contract e-mail sent from "Envoyer pour signature": recorded as a
    // note event with its template, read here as what it was.
    const isSignatureLinkSent =
      activity.activityType === "note_updated" && activity.metadata?.templateId === "contract";
    const signatureLinkRecipient =
      isSignatureLinkSent && typeof activity.metadata?.to === "string"
        ? activity.metadata.to
        : null;
    // Damages declared: titled as such, their description kept under them.
    const isDamage =
      activity.activityType === "payment_added" && activity.metadata?.type === "damage";
    const damageNotes =
      isDamage && typeof activity.metadata?.notes === "string" && activity.metadata.notes.trim()
        ? activity.metadata.notes.trim()
        : null;
    const isPickupWithoutSignature =
      activity.activityType === "picked_up" && activity.metadata?.contractUnsigned === true;
    // Closed long after its end without the inspection the store requires.
    const isInspectionSkipped =
      (activity.activityType === "picked_up" || activity.activityType === "returned") &&
      Boolean(activity.metadata?.inspectionSkipped);
    // What came back, or the return undone, as the partial return's writer recorded it.
    const partialReturn = partialReturnActivityView(activity.activityType, activity.metadata);
    // The delivery fee, when the change moved it or who sets it.
    const deliveryFee = deliveryFeeActivityView(activity.activityType, activity.metadata);
    const lateFeeEvent = lateFeeActivityView(activity.activityType, activity.metadata);
    // Why it is no longer prepared: unmarked by the team, or a change that cleared it.
    const preparationClearedReason =
      activity.activityType === "preparation_cleared"
        ? PREPARATION_CLEARED_REASONS.find((reason) => reason === activity.metadata?.reason)
        : undefined;
    // A refund of an online payment, told as one, by the shape its writer gave the line.
    const refundView = refundActivityView(activity, { payments, refunds });
    const refundApprover = refundView?.kind === "refund" ? refundView.approvedBy : null;
    // Refunded from the dashboard: the person who did it, as a line by a user is signed.
    const refundRequester =
      refundView?.kind === "refund" && !refundApprover ? refundView.requestedBy : null;
    const signedBy = activity.user ?? refundRequester;
    const refundLine = refundView?.kind === "refund" ? refundView : null;
    const stripeCount =
      refundView?.kind === "stripe_count" && refundView.amount !== null
        ? formatCurrency(refundView.amount, paymentCurrency, formatLocale)
        : "";
    // Money given back or deleted is titled with the payments card's own words;
    // a refund of an online payment by the state Louez knows it in.
    const activityTitle = isDamage
      ? t("payment.damageRecorded")
      : isSignatureLinkSent
        ? t("contract.signatureLinkSent")
        : isPaymentRequest
          ? t("requestPaymentModal.success")
          : refundView
            ? t(refundActivityTitleKey(refundView), { amount: stripeCount })
            : paymentDisplay.title === "depositReturn"
              ? t("payment.types.depositReturn")
              : paymentDisplay.title === "refund"
                ? t("payment.refundBadge")
                : paymentDisplay.title === "deleted"
                  ? t("payment.deleted")
                  : t(`activity.${activity.activityType}`);
    const paymentTypeLabel =
      !isDamage && activity.activityType === "payment_added" && paymentDisplay.paymentType
        ? t(`payment.types.${paymentDisplay.paymentType}`)
        : null;
    // The icon says what the event means; the title is not tinted a second time.
    const Icon = isDamage
      ? AlertCircle
      : isSignatureLinkSent
        ? Send
        : isCreationEvent
          ? sourceIcon(activitySource)
          : ACTIVITY_ICON[activity.activityType];
    const iconTone =
      ICON_TONE[
        getActivityIconTone(activity.activityType, activity.metadata, {
          isRefund: Boolean(refundView),
        })
      ];

    // The money, signed as the payments card signs it.
    const amount = refundLine
      ? refundLine.amount !== null
        ? {
            text: `${REFUND_TONE[refundLine.state].sign}${formatCurrency(
              refundLine.amount,
              refundLine.currency || paymentCurrency,
              formatLocale,
            )}`,
            tone: REFUND_TONE[refundLine.state].tone,
          }
        : null
      : !refundView &&
          paymentAmount !== null &&
          PAYMENT_AMOUNT_ACTIVITY_TYPES.has(activity.activityType)
        ? {
            text: `${paymentDisplay.sign}${formatCurrency(paymentAmount, paymentCurrency, formatLocale)}`,
            tone: AMOUNT_TONE[paymentDisplay.tone],
          }
        : activity.activityType === "modified" && typeof activity.metadata?.difference === "number"
          ? {
              text: `${activity.metadata.difference >= 0 ? "+" : ""}${formatCurrency(
                activity.metadata.difference,
                currency,
                formatLocale,
              )}`,
              tone: activity.metadata.difference > 0 ? AMOUNT_TONE.in : AMOUNT_TONE.out,
            }
          : null;

    // What the old badges said, as plain words after the title.
    const extras: Array<{ text: string; tone?: string }> = [];
    const source = sourceWord(activitySource);
    if (source) extras.push({ text: source });
    if (isOverbooked) extras.push({ text: t("activity.overbooked"), tone: "text-destructive" });
    if (isPastTurnoverBuffer)
      extras.push({ text: t("activity.turnoverBufferOverridden"), tone: "text-warning" });
    if (contractSignatureMethod)
      extras.push({ text: t(`contract.methods.${contractSignatureMethod}`) });
    if (isPickupWithoutSignature)
      extras.push({ text: t("activity.contractUnsigned"), tone: "text-warning" });
    if (isInspectionSkipped)
      extras.push({ text: t("activity.inspectionSkipped"), tone: "text-warning" });
    if (preparationClearedReason)
      extras.push({ text: t(`activity.preparationClearedReasons.${preparationClearedReason}`) });
    // A signature from before signed PDFs were kept, set aside without its PDF:
    // by reopening the report, or by signing the contract again.
    if (
      (activity.activityType === "inspection_reopened" ||
        activity.activityType === "contract_signed") &&
      typeof activity.metadata?.unkeptVersion === "number"
    )
      extras.push({
        text: t("activity.signedPdfNotKept", { version: activity.metadata.unkeptVersion }),
        tone: "text-warning",
      });
    if (
      isStripePayment &&
      (activity.activityType === "payment_received" ||
        activity.activityType === "payment_initiated" ||
        activity.activityType === "payment_failed" ||
        activity.activityType === "payment_expired")
    )
      extras.push({ text: "Stripe" });
    if (paymentTypeLabel) extras.push({ text: paymentTypeLabel });
    // How late it came back, and why the store asks nothing for it.
    if (lateFeeEvent?.lateMinutes) extras.push({ text: late(lateFeeEvent.lateMinutes) });
    if (lateFeeEvent?.reason) {
      const offered = lateFeeWaiveReasonOf(lateFeeEvent.reason);
      extras.push({
        text: offered ? t(`lateFee.waiveReasons.${offered}`) : lateFeeEvent.reason,
      });
    }

    // Who: the member, the signer in store (with the member who took the signature,
    // as prod showed both), the customer, or Louez.
    const actor = contractSignerName
      ? signedBy
        ? `${contractSignerName} · ${shortPersonName(signedBy.name, signedBy.email)}`
        : contractSignerName
      : signedBy
        ? shortPersonName(signedBy.name, signedBy.email)
        : refundApprover
          ? `${t("activity.approvedBy")} ${shortPersonName(refundApprover.name, refundApprover.email)}`
          : activitySource === "online" || CUSTOMER_ACTIVITY_TYPES.has(activity.activityType)
            ? t("counter.history.byCustomer")
            : t("counter.history.byLouez");

    const isTechnicalDetailExpanded = Boolean(expandedTechnicalDetails[activity.id]);
    // A refund line says what it is in its title: an older writer's text ("Refund of …
    // processed") would state a settlement Louez does not know.
    const formattedDescription = refundView
      ? null
      : formatPaymentFailureDescription({
          activityType: activity.activityType,
          description: activity.description,
          metadata: activity.metadata,
          t: (key, values) => t(key, values),
        });

    return (
      <li key={activity.id} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-l py-xs">
        <time
          className="pt-[2px] text-body-s text-muted-foreground tabular-nums"
          dateTime={new Date(activity.createdAt).toISOString()}
        >
          {time(new Date(activity.createdAt))}
        </time>
        <EventLine icon={Icon} tone={iconTone}>
          <p className={META_LINE}>
            {/* The amount follows the title's words, and wraps with them. */}
            <span>
              {activityTitle}
              {amount ? <> {renderAmount(amount.text, amount.tone)}</> : null}
            </span>
            {extras.map((extra) => (
              <span key={extra.text} className={cn(META_ITEM, extra.tone)}>
                {extra.text}
              </span>
            ))}
            {actor ? <span className={META_ITEM}>{actor}</span> : null}
          </p>

          {/* What was damaged, as typed when declaring it */}
          {damageNotes && (
            <p className="text-body-s whitespace-pre-line text-muted-foreground">{damageNotes}</p>
          )}

          {/* Who the signature link went to */}
          {signatureLinkRecipient && (
            <p className="text-body-s break-all text-muted-foreground">{signatureLinkRecipient}</p>
          )}

          {deliveryFee && (
            <p className="text-body-s text-muted-foreground tabular-nums">
              {deliveryFee.backToAutomatic
                ? t("activity.deliveryFeeAutomatic")
                : t("activity.deliveryFee", {
                    previous: formatCurrency(deliveryFee.previous, currency, formatLocale),
                    updated: formatCurrency(deliveryFee.updated, currency, formatLocale),
                  })}
            </p>
          )}

          {/* What a partial return gave back, or the return undone */}
          {partialReturn && (
            <div className="space-y-xxs text-body-s text-muted-foreground">
              {partialReturn.kind === "returned" ? (
                <>
                  {partialReturn.returned.length > 0 && (
                    <p>
                      {t("activity.partialReturn.returned", {
                        items: partialReturn.returned.join(", "),
                      })}
                    </p>
                  )}
                  <p>
                    {partialReturn.stillOut.length > 0
                      ? t("activity.partialReturn.stillOut", {
                          items: partialReturn.stillOut.join(", "),
                        })
                      : t("activity.partialReturn.nothingStillOut")}
                  </p>
                  {partialReturn.maintenance.length > 0 && (
                    <p>
                      {t("activity.partialReturn.maintenance", {
                        units: partialReturn.maintenance.join(", "),
                      })}
                    </p>
                  )}
                  {partialReturn.email && (
                    <p>{t(`activity.partialReturn.email.${partialReturn.email}`)}</p>
                  )}
                </>
              ) : (
                <p>
                  {partialReturn.returnedAt
                    ? t("activity.partialReturn.undone", {
                        line: partialReturn.line,
                        date: formatStoreDate(
                          partialReturn.returnedAt,
                          timezone,
                          "COMPACT_DATETIME",
                          formatLocale,
                        ),
                      })
                    : partialReturn.line}
                </p>
              )}
            </div>
          )}

          {/* Description/Reason: a muted line, its technical detail on demand */}
          {formattedDescription && (
            <div className="text-body-s text-muted-foreground">
              <p className="text-pretty">{formattedDescription.message}</p>
              {formattedDescription.technicalMessage && (
                <>
                  <button
                    type="button"
                    className="inline-flex items-center gap-xs corner-xs font-medium outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => toggleTechnicalDetail(activity.id)}
                    aria-expanded={isTechnicalDetailExpanded}
                    data-attr="reservation-detail.timeline-technical-detail-toggle"
                  >
                    <ChevronDown
                      aria-hidden
                      className={cn(
                        "size-3 transition-transform",
                        isTechnicalDetailExpanded && "rotate-180",
                      )}
                    />
                    {tCommon("details")}
                  </button>
                  {isTechnicalDetailExpanded && (
                    // On the text's column, with the line above it; a long id breaks.
                    <p className="mt-xxs wrap-anywhere text-muted-foreground/80">
                      {t("activity.paymentFailure.technicalDetail", {
                        message: formattedDescription.technicalMessage,
                      })}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </EventLine>
      </li>
    );
  };

  // The days, newest first; each day's automatic messages apart.
  const days: Array<{ key: string; date: Date; events: Activity[]; automatic: Activity[] }> = [];
  for (const activity of visibleActivities) {
    const date = new Date(activity.createdAt);
    const key = dayKey(date, timezone);
    let day = days.find((entry) => entry.key === key);
    if (!day) {
      day = { key, date, events: [], automatic: [] };
      days.push(day);
    }
    const automatic =
      AUTOMATIC_TYPES.has(activity.activityType) && activity.metadata?.isPaymentRequest !== true;
    (automatic ? day.automatic : day.events).push(activity);
  }

  return (
    <div>
      {timelineActivities.length === 0 ? (
        // No event recorded: the creation, from the reservation itself.
        <ol className="flex flex-col">
          <li>
            <p className="text-body-s font-medium text-muted-foreground first-letter:uppercase">
              {dayLabel(new Date(reservationCreatedAt))}
            </p>
            <ul className="mt-xxs flex flex-col">
              <li className="grid grid-cols-[3rem_minmax(0,1fr)] gap-x-l py-xs">
                <time className="pt-[2px] text-body-s text-muted-foreground tabular-nums">
                  {time(new Date(reservationCreatedAt))}
                </time>
                <EventLine icon={sourceIcon(fallbackSource)} tone={ICON_TONE.muted}>
                  <p className={META_LINE}>
                    <span>{t("reservationCreated")}</span>
                    <span className={META_ITEM}>{sourceWord(fallbackSource)}</span>
                  </p>
                </EventLine>
              </li>
            </ul>
          </li>
        </ol>
      ) : (
        <ol className="flex flex-col">
          {days.map((day) => {
            const open = Boolean(openDays[day.key]);
            return (
              <li key={day.key} className="py-s first:pt-zero">
                <p className="text-body-s font-medium text-muted-foreground first-letter:uppercase">
                  {dayLabel(day.date)}
                </p>
                <ul className="mt-xxs flex flex-col">
                  {day.events.map(renderActivityItem)}
                  {day.automatic.length > 0 ? (
                    <>
                      <li>
                        <button
                          type="button"
                          aria-expanded={open}
                          data-attr="reservation-detail.history-automatic-toggle"
                          onClick={() =>
                            setOpenDays((current) => ({ ...current, [day.key]: !open }))
                          }
                          className="-mx-s grid w-[calc(100%+var(--space-s)*2)] grid-cols-[3rem_minmax(0,1fr)] gap-x-l corner-s px-s py-xs text-start text-body-s text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span />
                          {/* The chevron in the icons' column, the words in the titles'. */}
                          <span className="flex items-center gap-x-s">
                            <ChevronRight
                              aria-hidden
                              className={cn(
                                "size-3.5 shrink-0 transition-transform",
                                open && "rotate-90",
                              )}
                            />
                            {t("counter.history.automatic", { count: day.automatic.length })}
                          </span>
                        </button>
                      </li>
                      {open ? day.automatic.map(renderActivityItem) : null}
                    </>
                  ) : null}
                </ul>
              </li>
            );
          })}
        </ol>
      )}

      {/* The landing demos open on the latest events: the rest on demand. */}
      {hasMoreActivities && (
        <Button
          variant="ghost"
          className="mt-l w-full text-body-s"
          onClick={() => setIsExpanded(!isExpanded)}
          data-attr="reservation-detail.timeline-expand-toggle"
        >
          {isExpanded ? (
            t("activity.showLess")
          ) : (
            <>
              <ChevronDown data-slot="icon" />
              {t("activity.showAll", { count: timelineActivities.length })}
            </>
          )}
        </Button>
      )}
    </div>
  );
}

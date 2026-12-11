'use client'

import { GlobeSolidIcon, TriangleAlertIcon, UserPlusSolidIcon } from '@louez/ui/icons'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  Archive,
  ArchiveRestore,
  Clock,
  CheckCircle,
  XCircle,
  ArrowUpRight,
  ArrowDownRight,
  FileText,
  CreditCard,
  User,
  Ban,
  Plus,
  Globe,
  UserPlus,
  ShieldCheck,
  ShieldX,
  Banknote,
  Wifi,
  Hourglass,
  AlertCircle,
  Link,
  Pencil,
  ChevronDown,
  ClipboardCheck,
  ClipboardX,
  PenLine,
  FileCheck2,
  Phone,
  Send,
  PackageMinus,
  Undo2,
  PackageCheck,
  PackageX,
} from 'lucide-react'

import { Alert, AlertDescription, AlertTitle, Card, CardContent, CardHeader, CardTitle } from '@louez/ui'
import { Badge } from '@louez/ui'
import { IconTile } from '@louez/ui/components/icon-tile'
import { Button } from '@louez/ui'
import { Avatar, AvatarFallback, AvatarImage } from '@louez/ui'
import { cn, formatCurrency } from '@louez/utils'
import { PREPARATION_CLEARED_REASONS } from '@louez/api/contracts/reservations'

import { useFormatLocale } from '@/hooks/use-format-locale'
import { formatStoreDate } from '@/lib/utils/store-date'
import { useStoreTimezone } from '@/contexts/store-context'
import {
  showsOverbookedBadge,
  showsTurnoverBufferOverriddenBadge,
} from './utils/capacity-verdict-badge'
import { readPaymentRow } from '@/lib/reservations/util.payment-status'
import { formatPaymentFailureDescription } from './utils/payment-failure-description'
import {
  getPaymentActivityDisplay,
  isHiddenActivity,
  type PaymentActivityTone,
} from './util.activity-timeline'
import {
  type RefundActivityContext,
  refundActivityTitleKey,
  refundActivityView,
} from './utils/refund-activity'
import { partialReturnActivityView } from './util.partial-return-activity'

type ActivityType =
  | 'created'
  | 'confirmed'
  | 'rejected'
  | 'cancelled'
  | 'picked_up'
  | 'returned'
  | 'note_updated'
  | 'payment_added'
  | 'payment_updated'
  | 'payment_received'
  | 'payment_initiated'
  | 'payment_failed'
  | 'payment_expired'
  | 'deposit_authorized'
  | 'deposit_captured'
  | 'deposit_released'
  | 'deposit_failed'
  | 'access_link_sent'
  | 'modified'
  // Inspection events
  | 'inspection_departure_started'
  | 'inspection_departure_completed'
  | 'inspection_return_started'
  | 'inspection_return_completed'
  | 'inspection_damage_detected'
  | 'inspection_signed'
  | 'quote_accepted'
  | 'quote_declined'
  | 'contract_signed'
  | 'archived'
  | 'restored'
  | 'partial_return'
  | 'partial_return_cancelled'
  | 'prepared'
  | 'preparation_cleared'

// Done by the customer themselves when no staff member is attached to the activity.
const CUSTOMER_ACTIVITY_TYPES = new Set<ActivityType>([
  'payment_received',
  'payment_initiated',
  'payment_failed',
  'payment_expired',
  'contract_signed',
])

interface Activity {
  id: string
  activityType: ActivityType
  description: string | null
  metadata: Record<string, unknown> | null
  createdAt: Date
  user: {
    id: string
    name: string | null
    email: string
    image: string | null
  } | null
}

interface ActivityTimelinePayment {
  id?: string
  type: string
  method: string
  status: string
  paidAt: Date | string | null
  amount: string | number
  currency?: string | null
  stripePaymentIntentId?: string | null
  stripeCheckoutSessionId?: string | null
  stripeRefundId?: string | null
  refundOfPaymentId?: string | null
}

interface ActivityTimelineV2Props {
  activities: Activity[]
  payments?: ActivityTimelinePayment[]
  /** The refunds asked through Louez (`reservation.refunds`): Stripe's word, who approved. */
  refunds?: RefundActivityContext['refunds']
  reservationCreatedAt: Date
  reservationSource: string | null
  currency?: string
  initialVisibleCount?: number
}

const PAYMENT_AMOUNT_ACTIVITY_TYPES = new Set<ActivityType>([
  'payment_added',
  'payment_updated',
  'payment_received',
  'payment_initiated',
  'payment_failed',
  'payment_expired',
  'deposit_authorized',
  'deposit_captured',
  'deposit_released',
  'deposit_failed',
])

// Green is money collected; money given back or deleted stays neutral.
const PAYMENT_TONE_VARIANT = {
  in: 'success',
  out: 'expired',
  neutral: 'expired',
  pending: 'submitted',
  failed: 'failed',
  request: 'progress',
} as const satisfies Record<PaymentActivityTone, string>

/** Damages declared: red, as their button. */
const DAMAGE_ICON = {
  bgColor: 'bg-destructive/10',
  iconColor: 'text-destructive',
}

const NEUTRAL_ICON = {
  bgColor: 'bg-muted',
  iconColor: 'text-muted-foreground',
}

/**
 * A refund line's amount badge, by the reader's state: made, issued at Stripe,
 * in progress, failed. In the history's own tones: money given back is
 * neutral, what Stripe has not settled yet is pending.
 */
const REFUND_BADGE = {
  done: { variant: PAYMENT_TONE_VARIANT.out, sign: '-' },
  issued: { variant: PAYMENT_TONE_VARIANT.pending, sign: '-' },
  processing: { variant: PAYMENT_TONE_VARIANT.pending, sign: '-' },
  failed: { variant: PAYMENT_TONE_VARIANT.failed, sign: '' },
} as const

/** Each activity's icon. Its circle's colors are in ACTIVITY_ICON_STYLE. */
const ACTIVITY_ICON: Record<ActivityType, typeof Clock> = {
  created: Plus,
  confirmed: CheckCircle,
  rejected: XCircle,
  cancelled: Ban,
  picked_up: ArrowUpRight,
  returned: ArrowDownRight,
  note_updated: FileText,
  payment_added: CreditCard,
  payment_updated: CreditCard,
  payment_received: Wifi,
  payment_initiated: Hourglass,
  payment_failed: AlertCircle,
  payment_expired: Clock,
  deposit_authorized: ShieldCheck,
  deposit_captured: Banknote,
  deposit_released: ShieldCheck,
  deposit_failed: ShieldX,
  access_link_sent: Link,
  modified: Pencil,
  // Inspection events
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
}

/** Each activity's icon circle: background and icon colors. */
const ACTIVITY_ICON_STYLE: Record<ActivityType, { bgColor: string; iconColor: string }> = {
  created: {
    // Creation is an ordinary event: stone, not Outremer.
    bgColor: 'bg-muted',
    iconColor: 'text-foreground',
  },
  confirmed: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  rejected: {
    bgColor: 'bg-destructive/10',
    iconColor: 'text-destructive',
  },
  cancelled: {
    bgColor: 'bg-destructive/10',
    iconColor: 'text-destructive',
  },
  picked_up: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  returned: {
    bgColor: 'bg-muted',
    iconColor: 'text-muted-foreground',
  },
  note_updated: {
    bgColor: 'bg-muted',
    iconColor: 'text-muted-foreground',
  },
  payment_added: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  payment_updated: {
    bgColor: 'bg-warning/10',
    iconColor: 'text-warning-ink',
  },
  payment_received: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  payment_initiated: {
    bgColor: 'bg-muted',
    iconColor: 'text-muted-foreground',
  },
  payment_failed: {
    bgColor: 'bg-destructive/10',
    iconColor: 'text-destructive',
  },
  payment_expired: {
    bgColor: 'bg-muted',
    iconColor: 'text-muted-foreground',
  },
  deposit_authorized: {
    bgColor: 'bg-warning/10',
    iconColor: 'text-warning-ink',
  },
  deposit_captured: {
    bgColor: 'bg-destructive/10',
    iconColor: 'text-destructive',
  },
  deposit_released: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  deposit_failed: {
    bgColor: 'bg-destructive/10',
    iconColor: 'text-destructive',
  },
  access_link_sent: {
    bgColor: 'bg-muted',
    iconColor: 'text-muted-foreground',
  },
  modified: {
    bgColor: 'bg-warning/10',
    iconColor: 'text-warning-ink',
  },
  // Inspection events
  inspection_departure_started: {
    bgColor: 'bg-muted',
    iconColor: 'text-muted-foreground',
  },
  inspection_departure_completed: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  inspection_return_started: {
    bgColor: 'bg-muted',
    iconColor: 'text-muted-foreground',
  },
  inspection_return_completed: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  inspection_damage_detected: {
    bgColor: 'bg-destructive/10',
    iconColor: 'text-destructive',
  },
  inspection_signed: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  quote_accepted: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  quote_declined: {
    bgColor: 'bg-destructive/10',
    iconColor: 'text-destructive',
  },
  contract_signed: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  archived: {
    bgColor: 'bg-muted',
    iconColor: 'text-muted-foreground',
  },
  restored: {
    bgColor: 'bg-info/10',
    iconColor: 'text-info-ink',
  },
  partial_return: {
    bgColor: 'bg-info/10',
    iconColor: 'text-info-ink',
  },
  partial_return_cancelled: {
    bgColor: 'bg-warning/10',
    iconColor: 'text-warning-ink',
  },
  prepared: {
    bgColor: 'bg-success/12',
    iconColor: 'text-success',
  },
  preparation_cleared: {
    bgColor: 'bg-warning/10',
    iconColor: 'text-warning-ink',
  },
}

function getUserInitials(name: string | null, email: string): string {
  if (name) {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)
  }
  return email[0].toUpperCase()
}

export function ActivityTimelineV2({
  activities,
  payments = [],
  refunds = [],
  reservationCreatedAt,
  reservationSource,
  currency = 'EUR',
  initialVisibleCount = 3,
}: ActivityTimelineV2Props) {
  const t = useTranslations('dashboard.reservations')
  const tCommon = useTranslations('common')
  const tPages = useTranslations('dashboard.aiAssistant.pages')
  const { intl: formatLocale } = useFormatLocale()
  const timezone = useStoreTimezone()
  const [isExpanded, setIsExpanded] = useState(false)
  const [expandedTechnicalDetails, setExpandedTechnicalDetails] = useState<Record<string, boolean>>({})

  // Sort activities by date (most recent first), without the ones the history leaves out
  const sortedActivities = activities
    .filter((activity) => !isHiddenActivity(activity.activityType, activity.metadata))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  // Build synthetic "payment_received" events from completed Stripe payments when
  // historical activity is missing (legacy data or webhook race edge-cases).
  const existingStripeSuccessByIntent = new Set<string>()
  const existingStripeSuccessBySession = new Set<string>()

  for (const activity of activities) {
    if (activity.activityType !== 'payment_received') continue
    if (activity.metadata?.method !== 'stripe') continue

    const paymentIntentId =
      typeof activity.metadata?.paymentIntentId === 'string'
        ? activity.metadata.paymentIntentId
        : undefined
    const checkoutSessionId =
      typeof activity.metadata?.checkoutSessionId === 'string'
        ? activity.metadata.checkoutSessionId
        : undefined

    if (paymentIntentId) existingStripeSuccessByIntent.add(paymentIntentId)
    if (checkoutSessionId) existingStripeSuccessBySession.add(checkoutSessionId)
  }

  const syntheticPaymentReceivedActivities: Activity[] = []

  for (const [index, payment] of payments.entries()) {
    if (payment.method !== 'stripe' || payment.status !== 'completed') continue
    if (payment.type !== 'rental' || !payment.paidAt) continue
    // Money received, never a refund: the reader the payment card uses.
    if (readPaymentRow(payment).kind !== 'receipt') continue

    const paymentIntentId = payment.stripePaymentIntentId || undefined
    const checkoutSessionId = payment.stripeCheckoutSessionId || undefined

    // We only synthesize when we can correlate to Stripe IDs.
    if (!paymentIntentId && !checkoutSessionId) continue

    const alreadyLogged =
      (paymentIntentId && existingStripeSuccessByIntent.has(paymentIntentId)) ||
      (checkoutSessionId && existingStripeSuccessBySession.has(checkoutSessionId))

    if (alreadyLogged) continue

    const paidAt = new Date(payment.paidAt)
    if (Number.isNaN(paidAt.getTime())) continue

    const amount =
      typeof payment.amount === 'number'
        ? payment.amount
        : typeof payment.amount === 'string'
          ? parseFloat(payment.amount)
          : NaN

    syntheticPaymentReceivedActivities.push({
      id: `synthetic_payment_received_${paymentIntentId || checkoutSessionId || index}_${paidAt.getTime()}`,
      activityType: 'payment_received',
      description: null,
      metadata: {
        paymentIntentId: paymentIntentId ?? null,
        checkoutSessionId: checkoutSessionId ?? null,
        amount: Number.isFinite(amount) ? amount : null,
        currency: payment.currency || 'EUR',
        method: 'stripe',
        type: 'rental',
        source: 'synthetic_from_payments',
      },
      createdAt: paidAt,
      user: null,
    })

    if (paymentIntentId) existingStripeSuccessByIntent.add(paymentIntentId)
    if (checkoutSessionId) existingStripeSuccessBySession.add(checkoutSessionId)
  }

  const timelineActivities = [...sortedActivities, ...syntheticPaymentReceivedActivities].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  )

  // Find the creation activity to get source info
  const createdActivity = activities.find((a) => a.activityType === 'created')
  const isManualCreation =
    reservationSource === 'manual' || createdActivity?.metadata?.source === 'manual'

  const visibleActivities = isExpanded
    ? timelineActivities
    : timelineActivities.slice(0, initialVisibleCount)
  const hasMoreActivities = timelineActivities.length > initialVisibleCount

  const toggleTechnicalDetail = (activityId: string) => {
    setExpandedTechnicalDetails((prev) => ({
      ...prev,
      [activityId]: !prev[activityId],
    }))
  }

  const renderActivityItem = (activity: Activity, index: number) => {
    const isCreationEvent = activity.activityType === 'created'
    // A reservation the voice agent took says so, even when an older creation
    // event recorded it as "online".
    const activitySource = isCreationEvent
      ? reservationSource === 'phone'
        ? 'phone'
        : (activity.metadata?.source as string) || reservationSource
      : undefined
    // A capacity verdict: the booking was created, edited or confirmed over the stock.
    const isOverbooked = showsOverbookedBadge(activity)
    // Confirmed past the turnover buffer, on purpose.
    const isPastTurnoverBuffer = showsTurnoverBufferOverriddenBadge(activity)

    const Icon = activity.activityType === 'payment_added' && activity.metadata?.type === 'damage'
      ? AlertCircle
      : activity.activityType === 'note_updated' && activity.metadata?.templateId === 'contract'
      ? Send
      : isCreationEvent
      ? activitySource === 'manual'
        ? UserPlus
        : activitySource === 'phone'
          ? Phone
          : Globe
      : ACTIVITY_ICON[activity.activityType]

    const paymentDisplay = getPaymentActivityDisplay(activity.activityType, activity.metadata)
    const paymentAmount = paymentDisplay.amount
    const paymentCurrency =
      typeof activity.metadata?.currency === 'string' ? activity.metadata.currency : currency
    const isStripePayment = activity.metadata?.method === 'stripe'
    const isPaymentRequest = activity.metadata?.isPaymentRequest === true
    const contractSignatureMethod =
      activity.activityType === 'contract_signed' && typeof activity.metadata?.method === 'string'
        ? activity.metadata.method
        : null
    const contractSignerName =
      activity.activityType === 'contract_signed' &&
      typeof activity.metadata?.signerName === 'string'
        ? activity.metadata.signerName
        : null
    // The contract e-mail sent from "Envoyer pour signature": recorded as a
    // note event with its template, read here as what it was.
    const isSignatureLinkSent =
      activity.activityType === 'note_updated' && activity.metadata?.templateId === 'contract'
    const signatureLinkRecipient =
      isSignatureLinkSent && typeof activity.metadata?.to === 'string'
        ? activity.metadata.to
        : null
    // Damages declared: titled as such, their description kept under them.
    const isDamage =
      activity.activityType === 'payment_added' && activity.metadata?.type === 'damage'
    const damageNotes =
      isDamage && typeof activity.metadata?.notes === 'string' && activity.metadata.notes.trim()
        ? activity.metadata.notes.trim()
        : null
    const isPickupWithoutSignature =
      activity.activityType === 'picked_up' && activity.metadata?.contractUnsigned === true
    // What came back, or the return undone, as the partial return's writer recorded it.
    const partialReturn = partialReturnActivityView(activity.activityType, activity.metadata)
    // Why it is no longer prepared: unmarked by the team, or a change that cleared it.
    const preparationClearedReason =
      activity.activityType === 'preparation_cleared'
        ? PREPARATION_CLEARED_REASONS.find((reason) => reason === activity.metadata?.reason)
        : undefined
    // A refund of an online payment, told as one, by the shape its writer gave the line.
    const refundView = refundActivityView(activity, { payments, refunds })
    const refundApprover = refundView?.kind === 'refund' ? refundView.approvedBy : null
    // Refunded from the dashboard: the person who did it, as a line by a user is signed.
    const refundRequester =
      refundView?.kind === 'refund' && !refundApprover ? refundView.requestedBy : null
    const signedBy = activity.user ?? refundRequester
    // A refund's amount, as a badge; Stripe's count is written in its title, as information.
    const refundLine = refundView?.kind === 'refund' ? refundView : null
    const stripeCount =
      refundView?.kind === 'stripe_count' && refundView.amount !== null
        ? formatCurrency(refundView.amount, paymentCurrency, formatLocale)
        : ''
    // Money given back or deleted is titled with the payments card's own words;
    // a refund of an online payment by the state Louez knows it in.
    const activityTitle = isDamage
      ? t('payment.damageRecorded')
      : isSignatureLinkSent
      ? t('contract.signatureLinkSent')
      : isPaymentRequest
      ? t('requestPaymentModal.success')
      : refundView
      ? t(refundActivityTitleKey(refundView), { amount: stripeCount })
      : paymentDisplay.title === 'depositReturn'
        ? t('payment.types.depositReturn')
        : paymentDisplay.title === 'refund'
          ? t('payment.refundBadge')
          : paymentDisplay.title === 'deleted'
            ? t('payment.deleted')
            : t(`activity.${activity.activityType}`)
    const paymentTypeLabel =
      !isDamage && activity.activityType === 'payment_added' && paymentDisplay.paymentType
        ? t(`payment.types.${paymentDisplay.paymentType}`)
        : null
    const iconColors = isDamage
      ? DAMAGE_ICON
      : isSignatureLinkSent
      ? ACTIVITY_ICON_STYLE.access_link_sent
      : refundView || paymentDisplay.tone === 'out' || paymentDisplay.title === 'deleted'
        ? NEUTRAL_ICON
        : ACTIVITY_ICON_STYLE[activity.activityType]

    const isLastVisibleBeforeFade =
      !isExpanded && index === initialVisibleCount - 1 && hasMoreActivities
    const isTechnicalDetailExpanded = Boolean(expandedTechnicalDetails[activity.id])
    // A refund line says what it is in its title: an older writer's text ("Refund of …
    // processed") would state a settlement Louez does not know.
    const formattedDescription = refundView
      ? null
      : formatPaymentFailureDescription({
          activityType: activity.activityType,
          description: activity.description,
          metadata: activity.metadata,
          t: (key, values) => t(key, values),
        })

    return (
      <div
        key={activity.id}
        className={cn(
          'relative flex gap-l pl-xs transition-opacity duration-300',
          isLastVisibleBeforeFade && 'opacity-60'
        )}
      >
        {/* Icon Circle */}
        <div
          className={cn(
            'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center corner-full',
            iconColors.bgColor
          )}
        >
          <Icon className={cn('h-4 w-4', iconColors.iconColor)} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0 pt-xxs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-xs">
            <div className="flex items-center gap-m flex-wrap">
              <p className="font-medium text-body-m">{activityTitle}</p>
              {/* Source badge for creation events: taken by the voice agent, by hand, or online */}
              {activitySource === 'phone' ? (
                <Badge variant="info" size="xs">
                  <Phone className="h-2.5 w-2.5 mr-xxs" />
                  {tPages('voice.title')}
                </Badge>
              ) : activitySource && (
                <Badge
                  variant={activitySource === 'manual' ? 'progress' : 'success'}
                  size="xs"
                >
                  {activitySource === 'manual' ? (
                    <>
                      <UserPlusSolidIcon className="h-2.5 w-2.5 mr-xxs" />
                      {t('sourceManual')}
                    </>
                  ) : (
                    <>
                      <GlobeSolidIcon className="h-2.5 w-2.5 mr-xxs" />
                      {t('sourceOnline')}
                    </>
                  )}
                </Badge>
              )}
              {isOverbooked && (
                <Badge variant="failed" size="xs">
                  {t('activity.overbooked')}
                </Badge>
              )}
              {isPastTurnoverBuffer && (
                <Badge variant="warning" size="xs">
                  {t('activity.turnoverBufferOverridden')}
                </Badge>
              )}
              {contractSignatureMethod && (
                <Badge variant="tertiary" size="xs">
                  {t(`contract.methods.${contractSignatureMethod}`)}
                </Badge>
              )}
              {isPickupWithoutSignature && (
                <Badge variant="warning" size="xs">
                  {t('activity.contractUnsigned')}
                </Badge>
              )}
              {preparationClearedReason && (
                <Badge variant="tertiary" size="xs">
                  {t(`activity.preparationClearedReasons.${preparationClearedReason}`)}
                </Badge>
              )}
              {/* Stripe badge for online payment activities */}
              {(activity.activityType === 'payment_received' ||
                activity.activityType === 'payment_initiated' ||
                activity.activityType === 'payment_failed' ||
                activity.activityType === 'payment_expired') &&
                isStripePayment && (
                  <Badge variant="submitted" size="xs">
                    Stripe
                  </Badge>
                )}
              {/* Type of the money recorded */}
              {paymentTypeLabel && (
                <Badge variant="tertiary" size="xs">
                  {paymentTypeLabel}
                </Badge>
              )}
              {/* A refund's amount: counted off (-), struck when Stripe failed it */}
              {refundLine && refundLine.amount !== null && (
                <Badge
                  variant={REFUND_BADGE[refundLine.state].variant}
                  size="xs"
                  className={cn('font-data', refundLine.state === 'failed' && 'line-through')}
                >
                  {REFUND_BADGE[refundLine.state].sign}
                  {formatCurrency(
                    refundLine.amount,
                    refundLine.currency || paymentCurrency,
                    formatLocale,
                  )}
                </Badge>
              )}
              {/* Payment amount badge */}
              {!refundView &&
                paymentAmount !== null &&
                PAYMENT_AMOUNT_ACTIVITY_TYPES.has(activity.activityType) && (
                  <Badge
                    variant={PAYMENT_TONE_VARIANT[paymentDisplay.tone]}
                    size="xs"
                    className="font-data"
                  >
                    {paymentDisplay.sign}
                    {formatCurrency(paymentAmount, paymentCurrency, formatLocale)}
                  </Badge>
                )}
              {/* Modified amount badge */}
              {activity.activityType === 'modified' &&
                activity.metadata?.difference !== undefined && (
                  <Badge
                    variant={
                      (activity.metadata.difference as number) > 0
                        ? 'success'
                        : (activity.metadata.difference as number) < 0
                          ? 'failed'
                          : 'expired'
                    }
                    size="xs"
                    className="font-data"
                  >
                    {(activity.metadata.difference as number) >= 0 ? '+' : ''}
                    {formatCurrency(
                      activity.metadata.difference as number,
                      currency,
                      formatLocale,
                    )}
                  </Badge>
                )}
            </div>
            <time className="text-body-s text-muted-foreground">
              {formatStoreDate(
                new Date(activity.createdAt),
                timezone,
                'COMPACT_DATETIME',
                formatLocale,
              )}
            </time>
          </div>

          {/* User info; a contract signed in store names its signer instead */}
          {signedBy && !contractSignerName && (
            <div className="flex items-center gap-m mt-xs">
              <Avatar className="h-4 w-4">
                <AvatarImage
                  src={signedBy.image || undefined}
                  alt={signedBy.name || signedBy.email}
                />
                <AvatarFallback className="text-body-xxs bg-muted">
                  {getUserInitials(signedBy.name, signedBy.email)}
                </AvatarFallback>
              </Avatar>
              <span className="text-body-s text-muted-foreground">
                {t('activityBy')}{' '}
                <span className="font-medium text-foreground">
                  {signedBy.name || signedBy.email}
                </span>
              </span>
            </div>
          )}

          {/* The person who approved a refund an agent asked for */}
          {!activity.user && refundApprover && (
            <div className="flex items-center gap-m mt-xs">
              <Avatar className="h-4 w-4">
                <AvatarImage
                  src={refundApprover.image || undefined}
                  alt={refundApprover.name || refundApprover.email}
                />
                <AvatarFallback className="text-body-xxs bg-muted">
                  {getUserInitials(refundApprover.name, refundApprover.email)}
                </AvatarFallback>
              </Avatar>
              <span className="text-body-s text-muted-foreground">
                {t('activity.approvedBy')}{' '}
                <span className="font-medium text-foreground">
                  {refundApprover.name || refundApprover.email}
                </span>
              </span>
            </div>
          )}

          {/* Signer of a contract signed in store, on the renter's device: "par …",
              as any other author, under the "Contrat signé" title */}
          {contractSignerName && (
            <div className="flex items-center gap-m mt-xs">
              <IconTile size={null} shape="round" className="size-4">
                <User className="size-2.5 text-muted-foreground" />
              </IconTile>
              <span className="text-body-s text-muted-foreground">
                {t('activityBy')}{' '}
                <span className="font-medium text-foreground">{contractSignerName}</span>
              </span>
            </div>
          )}

          {/* Show "by customer" for online reservations/payments */}
          {!signedBy &&
            !contractSignerName &&
            (activitySource === 'online' || CUSTOMER_ACTIVITY_TYPES.has(activity.activityType)) && (
              <div className="flex items-center gap-m mt-xs">
                <IconTile size={null} shape="round" className="size-4">
                  <User className="size-2.5 text-muted-foreground" />
                </IconTile>
                <span className="text-body-s text-muted-foreground">{t('activityByCustomer')}</span>
              </div>
            )}

          {/* Show "system" for other cases without user */}
          {!signedBy &&
            !refundApprover &&
            activitySource !== 'online' &&
            !activitySource &&
            !CUSTOMER_ACTIVITY_TYPES.has(activity.activityType) && (
              <div className="flex items-center gap-m mt-xs">
                <IconTile size={null} shape="round" className="size-4">
                  <User className="size-2.5 text-muted-foreground" />
                </IconTile>
                <span className="text-body-s text-muted-foreground">{t('activitySystem')}</span>
              </div>
            )}

          {/* What was damaged, as typed when declaring it */}
          {damageNotes && (
            <Alert role="status" variant="error" className="mt-s">
              <TriangleAlertIcon />
              <AlertTitle>{t('payment.damageDescription')}</AlertTitle>
              <AlertDescription className="whitespace-pre-line">{damageNotes}</AlertDescription>
            </Alert>
          )}

          {/* Who the signature link went to */}
          {signatureLinkRecipient && (
            <p className="mt-xs text-body-s text-muted-foreground break-all">{signatureLinkRecipient}</p>
          )}

          {/* What a partial return gave back, or the return undone */}
          {partialReturn && (
            <div className="mt-s space-y-xxs corner-s bg-muted/50 px-s py-xs text-body-s text-muted-foreground">
              {partialReturn.kind === 'returned' ? (
                <>
                  {partialReturn.returned.length > 0 && (
                    <p>
                      {t('activity.partialReturn.returned', {
                        items: partialReturn.returned.join(', '),
                      })}
                    </p>
                  )}
                  <p>
                    {partialReturn.stillOut.length > 0
                      ? t('activity.partialReturn.stillOut', {
                          items: partialReturn.stillOut.join(', '),
                        })
                      : t('activity.partialReturn.nothingStillOut')}
                  </p>
                  {partialReturn.maintenance.length > 0 && (
                    <p>
                      {t('activity.partialReturn.maintenance', {
                        units: partialReturn.maintenance.join(', '),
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
                    ? t('activity.partialReturn.undone', {
                        line: partialReturn.line,
                        date: formatStoreDate(
                          partialReturn.returnedAt,
                          timezone,
                          'COMPACT_DATETIME',
                          formatLocale,
                        ),
                      })
                    : partialReturn.line}
                </p>
              )}
            </div>
          )}

          {/* Description/Reason */}
          {formattedDescription && (
            <div className="mt-s inline-block corner-m bg-muted px-m py-xs">
              <p className="text-body-s text-muted-foreground">{formattedDescription.message}</p>
              {formattedDescription.technicalMessage && (
                <div className="mt-xs">
                  <button
                    type="button"
                    className={cn(
                      'inline-flex items-center gap-xs',
                      'text-body-s font-medium',
                      'text-muted-foreground/80 transition-colors',
                      'hover:text-foreground',
                    )}
                    onClick={() => toggleTechnicalDetail(activity.id)}
                  >
                    <ChevronDown
                      className={cn(
                        'h-3 w-3 transition-transform',
                        isTechnicalDetailExpanded && 'rotate-180'
                      )}
                    />
                    {tCommon('details')}
                  </button>
                  {isTechnicalDetailExpanded && (
                    <p className="mt-xs text-body-s text-muted-foreground/80">
                      {t('activity.paymentFailure.technicalDetail', {
                        message: formattedDescription.technicalMessage,
                      })}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-m text-body-l">
          <Clock className="h-4 w-4" />
          {t('history')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="relative">
          {/* Timeline line */}
          <div className="absolute left-4 top-0 bottom-0 w-px bg-border" />

          <div className="space-y-xl">
            {timelineActivities.length === 0 ? (
              // Fallback: show creation event if no activities
              <div className="relative flex gap-l pl-xs">
                <div
                  className={cn(
                    'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center',
                    'corner-full',
                    'bg-muted'
                  )}
                >
                  {isManualCreation ? (
                    <UserPlus className="h-4 w-4 text-foreground" />
                  ) : reservationSource === 'phone' ? (
                    <Phone className="h-4 w-4 text-foreground" />
                  ) : (
                    <Globe className="h-4 w-4 text-foreground" />
                  )}
                </div>
                <div className="flex-1 min-w-0 pt-xxs">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-xs">
                    <div className="flex items-center gap-m flex-wrap">
                      <p className="font-medium text-body-m">{t('reservationCreated')}</p>
                      {reservationSource === 'phone' ? (
                        <Badge variant="info" size="xs">
                          <Phone className="h-2.5 w-2.5 mr-xxs" />
                          {tPages('voice.title')}
                        </Badge>
                      ) : (
                      <Badge
                        variant={isManualCreation ? 'progress' : 'success'}
                        size="xs"
                      >
                        {isManualCreation ? (
                          <>
                            <UserPlusSolidIcon className="h-2.5 w-2.5 mr-xxs" />
                            {t('sourceManual')}
                          </>
                        ) : (
                          <>
                            <GlobeSolidIcon className="h-2.5 w-2.5 mr-xxs" />
                            {t('sourceOnline')}
                          </>
                        )}
                      </Badge>
                      )}
                    </div>
                    <time className="text-body-s text-muted-foreground">
                      {formatStoreDate(
                        reservationCreatedAt,
                        timezone,
                        'COMPACT_DATETIME',
                        formatLocale,
                      )}
                    </time>
                  </div>
                </div>
              </div>
            ) : (
              visibleActivities.map((activity, index) => renderActivityItem(activity, index))
            )}
          </div>

          {/* Fade overlay when collapsed and has more */}
          {!isExpanded && hasMoreActivities && (
            <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-card via-card/80 to-transparent pointer-events-none" />
          )}
        </div>

        {/* Show more button */}
        {hasMoreActivities && (
          <Button
            variant="ghost"
            className="w-full mt-l text-body-s"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {isExpanded ? (
              t('activity.showLess')
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5 mr-xs" />
                {t('activity.showAll', { count: timelineActivities.length })}
              </>
            )}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

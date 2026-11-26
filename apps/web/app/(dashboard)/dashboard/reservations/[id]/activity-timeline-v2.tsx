'use client'

import { GlobeSolidIcon, UserPlusSolidIcon } from '@louez/ui/icons'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import {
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
} from 'lucide-react'

import { Card, CardContent, CardHeader, CardTitle } from '@louez/ui'
import { Badge } from '@louez/ui'
import { Button } from '@louez/ui'
import { Avatar, AvatarFallback, AvatarImage } from '@louez/ui'
import { cn, formatCurrency } from '@louez/utils'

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
  bgColor: 'bg-red-100 dark:bg-red-950/50',
  iconColor: 'text-red-600 dark:text-red-400',
}

const NEUTRAL_ICON = {
  bgColor: 'bg-gray-100 dark:bg-gray-900/50',
  iconColor: 'text-gray-600 dark:text-gray-400',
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

const ACTIVITY_CONFIG: Record<
  ActivityType,
  {
    icon: typeof Clock
    bgColor: string
    iconColor: string
  }
> = {
  created: {
    icon: Plus,
    bgColor: 'bg-primary/10',
    iconColor: 'text-primary',
  },
  confirmed: {
    icon: CheckCircle,
    bgColor: 'bg-emerald-100 dark:bg-emerald-950/50',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  rejected: {
    icon: XCircle,
    bgColor: 'bg-red-100 dark:bg-red-950/50',
    iconColor: 'text-red-600 dark:text-red-400',
  },
  cancelled: {
    icon: Ban,
    bgColor: 'bg-red-100 dark:bg-red-950/50',
    iconColor: 'text-red-600 dark:text-red-400',
  },
  picked_up: {
    icon: ArrowUpRight,
    bgColor: 'bg-emerald-100 dark:bg-emerald-950/50',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  returned: {
    icon: ArrowDownRight,
    bgColor: 'bg-blue-100 dark:bg-blue-950/50',
    iconColor: 'text-blue-600 dark:text-blue-400',
  },
  note_updated: {
    icon: FileText,
    bgColor: 'bg-gray-100 dark:bg-gray-900/50',
    iconColor: 'text-gray-600 dark:text-gray-400',
  },
  payment_added: {
    icon: CreditCard,
    bgColor: 'bg-emerald-100 dark:bg-emerald-950/50',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  payment_updated: {
    icon: CreditCard,
    bgColor: 'bg-amber-100 dark:bg-amber-950/50',
    iconColor: 'text-amber-600 dark:text-amber-400',
  },
  payment_received: {
    icon: Wifi,
    bgColor: 'bg-emerald-100 dark:bg-emerald-950/50',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  payment_initiated: {
    icon: Hourglass,
    bgColor: 'bg-blue-100 dark:bg-blue-950/50',
    iconColor: 'text-blue-600 dark:text-blue-400',
  },
  payment_failed: {
    icon: AlertCircle,
    bgColor: 'bg-red-100 dark:bg-red-950/50',
    iconColor: 'text-red-600 dark:text-red-400',
  },
  payment_expired: {
    icon: Clock,
    bgColor: 'bg-gray-100 dark:bg-gray-900/50',
    iconColor: 'text-gray-600 dark:text-gray-400',
  },
  deposit_authorized: {
    icon: ShieldCheck,
    bgColor: 'bg-amber-100 dark:bg-amber-950/50',
    iconColor: 'text-amber-600 dark:text-amber-400',
  },
  deposit_captured: {
    icon: Banknote,
    bgColor: 'bg-red-100 dark:bg-red-950/50',
    iconColor: 'text-red-600 dark:text-red-400',
  },
  deposit_released: {
    icon: ShieldCheck,
    bgColor: 'bg-emerald-100 dark:bg-emerald-950/50',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  deposit_failed: {
    icon: ShieldX,
    bgColor: 'bg-red-100 dark:bg-red-950/50',
    iconColor: 'text-red-600 dark:text-red-400',
  },
  access_link_sent: {
    icon: Link,
    bgColor: 'bg-blue-100 dark:bg-blue-950/50',
    iconColor: 'text-blue-600 dark:text-blue-400',
  },
  modified: {
    icon: Pencil,
    bgColor: 'bg-amber-100 dark:bg-amber-950/50',
    iconColor: 'text-amber-600 dark:text-amber-400',
  },
  // Inspection events
  inspection_departure_started: {
    icon: ClipboardCheck,
    bgColor: 'bg-blue-100 dark:bg-blue-950/50',
    iconColor: 'text-blue-600 dark:text-blue-400',
  },
  inspection_departure_completed: {
    icon: ClipboardCheck,
    bgColor: 'bg-emerald-100 dark:bg-emerald-950/50',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  inspection_return_started: {
    icon: ClipboardCheck,
    bgColor: 'bg-blue-100 dark:bg-blue-950/50',
    iconColor: 'text-blue-600 dark:text-blue-400',
  },
  inspection_return_completed: {
    icon: ClipboardCheck,
    bgColor: 'bg-emerald-100 dark:bg-emerald-950/50',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  inspection_damage_detected: {
    icon: ClipboardX,
    bgColor: 'bg-red-100 dark:bg-red-950/50',
    iconColor: 'text-red-600 dark:text-red-400',
  },
  inspection_signed: {
    icon: PenLine,
    bgColor: 'bg-emerald-100 dark:bg-emerald-950/50',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  quote_accepted: {
    icon: CheckCircle,
    bgColor: 'bg-emerald-100 dark:bg-emerald-950/50',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  quote_declined: {
    icon: XCircle,
    bgColor: 'bg-red-100 dark:bg-red-950/50',
    iconColor: 'text-red-600 dark:text-red-400',
  },
  contract_signed: {
    icon: FileCheck2,
    bgColor: 'bg-emerald-100 dark:bg-emerald-950/50',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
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
    const config = ACTIVITY_CONFIG[activity.activityType]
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
      : config.icon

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
      ? ACTIVITY_CONFIG.access_link_sent
      : refundView || paymentDisplay.tone === 'out' || paymentDisplay.title === 'deleted'
        ? NEUTRAL_ICON
        : config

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
          'relative flex gap-3 pl-1 transition-opacity duration-300',
          isLastVisibleBeforeFade && 'opacity-60'
        )}
      >
        {/* Icon Circle */}
        <div
          className={cn(
            'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
            iconColors.bgColor
          )}
        >
          <Icon className={cn('h-4 w-4', iconColors.iconColor)} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0 pt-0.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="font-medium text-sm">{activityTitle}</p>
              {/* Source badge for creation events: taken by the voice agent, by hand, or online */}
              {activitySource === 'phone' ? (
                <Badge variant="info" className="h-4 px-1.5 py-0 text-[10px]">
                  <Phone className="h-2.5 w-2.5 mr-0.5" />
                  {tPages('voice.title')}
                </Badge>
              ) : activitySource && (
                <Badge
                  variant={activitySource === 'manual' ? 'progress' : 'success'}
                  className="h-4 px-1.5 py-0 text-[10px]"
                >
                  {activitySource === 'manual' ? (
                    <>
                      <UserPlusSolidIcon className="h-2.5 w-2.5 mr-0.5" />
                      {t('sourceManual')}
                    </>
                  ) : (
                    <>
                      <GlobeSolidIcon className="h-2.5 w-2.5 mr-0.5" />
                      {t('sourceOnline')}
                    </>
                  )}
                </Badge>
              )}
              {isOverbooked && (
                <Badge variant="failed" className="text-[10px] px-1.5 py-0 h-4 border-0">
                  {t('activity.overbooked')}
                </Badge>
              )}
              {isPastTurnoverBuffer && (
                <Badge variant="warning" className="text-[10px] px-1.5 py-0 h-4 border-0">
                  {t('activity.turnoverBufferOverridden')}
                </Badge>
              )}
              {contractSignatureMethod && (
                <Badge variant="tertiary" className="text-[10px] px-1.5 py-0 h-4 border-0">
                  {t(`contract.methods.${contractSignatureMethod}`)}
                </Badge>
              )}
              {isPickupWithoutSignature && (
                <Badge variant="warning" className="text-[10px] px-1.5 py-0 h-4 border-0">
                  {t('activity.contractUnsigned')}
                </Badge>
              )}
              {/* Stripe badge for online payment activities */}
              {(activity.activityType === 'payment_received' ||
                activity.activityType === 'payment_initiated' ||
                activity.activityType === 'payment_failed' ||
                activity.activityType === 'payment_expired') &&
                isStripePayment && (
                  <Badge variant="submitted" className="text-[10px] px-1.5 py-0 h-4 border-0">
                    Stripe
                  </Badge>
                )}
              {/* Type of the money recorded */}
              {paymentTypeLabel && (
                <Badge variant="tertiary" className="text-[10px] px-1.5 py-0 h-4 border-0">
                  {paymentTypeLabel}
                </Badge>
              )}
              {/* A refund's amount: counted off (-), struck when Stripe failed it */}
              {refundLine && refundLine.amount !== null && (
                <Badge
                  variant={REFUND_BADGE[refundLine.state].variant}
                  className={cn(
                    'h-4 px-1.5 py-0 font-mono text-[10px]',
                    refundLine.state === 'failed' && 'line-through'
                  )}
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
                    className="h-4 px-1.5 py-0 font-mono text-[10px]"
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
                    className="h-4 px-1.5 py-0 font-mono text-[10px]"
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
            <time className="text-xs text-muted-foreground">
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
            <div className="flex items-center gap-2 mt-1">
              <Avatar className="h-4 w-4">
                <AvatarImage
                  src={signedBy.image || undefined}
                  alt={signedBy.name || signedBy.email}
                />
                <AvatarFallback className="text-[8px] bg-muted">
                  {getUserInitials(signedBy.name, signedBy.email)}
                </AvatarFallback>
              </Avatar>
              <span className="text-xs text-muted-foreground">
                {t('activityBy')}{' '}
                <span className="font-medium text-foreground">
                  {signedBy.name || signedBy.email}
                </span>
              </span>
            </div>
          )}

          {/* The person who approved a refund an agent asked for */}
          {!activity.user && refundApprover && (
            <div className="flex items-center gap-2 mt-1">
              <Avatar className="h-4 w-4">
                <AvatarImage
                  src={refundApprover.image || undefined}
                  alt={refundApprover.name || refundApprover.email}
                />
                <AvatarFallback className="text-[8px] bg-muted">
                  {getUserInitials(refundApprover.name, refundApprover.email)}
                </AvatarFallback>
              </Avatar>
              <span className="text-xs text-muted-foreground">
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
            <div className="flex items-center gap-2 mt-1">
              <div className="flex h-4 w-4 items-center justify-center rounded-full bg-muted">
                <User className="h-2.5 w-2.5 text-muted-foreground" />
              </div>
              <span className="text-xs text-muted-foreground">
                {t('activityBy')}{' '}
                <span className="font-medium text-foreground">{contractSignerName}</span>
              </span>
            </div>
          )}

          {/* Show "by customer" for online reservations/payments */}
          {!signedBy &&
            !contractSignerName &&
            (activitySource === 'online' || CUSTOMER_ACTIVITY_TYPES.has(activity.activityType)) && (
              <div className="flex items-center gap-2 mt-1">
                <div className="flex h-4 w-4 items-center justify-center rounded-full bg-muted">
                  <User className="h-2.5 w-2.5 text-muted-foreground" />
                </div>
                <span className="text-xs text-muted-foreground">{t('activityByCustomer')}</span>
              </div>
            )}

          {/* Show "system" for other cases without user */}
          {!signedBy &&
            !refundApprover &&
            activitySource !== 'online' &&
            !activitySource &&
            !CUSTOMER_ACTIVITY_TYPES.has(activity.activityType) && (
              <div className="flex items-center gap-2 mt-1">
                <div className="flex h-4 w-4 items-center justify-center rounded-full bg-muted">
                  <User className="h-2.5 w-2.5 text-muted-foreground" />
                </div>
                <span className="text-xs text-muted-foreground">{t('activitySystem')}</span>
              </div>
            )}

          {/* What was damaged, as typed when declaring it */}
          {damageNotes && (
            <div className="mt-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 dark:bg-red-950/30">
              <p className="text-[11px] font-medium text-red-700 dark:text-red-300">
                {t('payment.damageDescription')}
              </p>
              <p className="text-xs whitespace-pre-line text-foreground/80">{damageNotes}</p>
            </div>
          )}

          {/* Who the signature link went to */}
          {signatureLinkRecipient && (
            <p className="mt-1 text-xs text-muted-foreground break-all">{signatureLinkRecipient}</p>
          )}

          {/* Description/Reason */}
          {formattedDescription && (
            <div className="mt-1.5 inline-block rounded-lg bg-muted/50 px-2 py-1">
              <p className="text-xs text-muted-foreground">{formattedDescription.message}</p>
              {formattedDescription.technicalMessage && (
                <div className="mt-1">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground/80 hover:text-foreground transition-colors"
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
                    <p className="mt-1 text-[11px] text-muted-foreground/80">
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
        <CardTitle className="flex items-center gap-2 text-base">
          <Clock className="h-4 w-4" />
          {t('history')}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="relative">
          {/* Timeline line */}
          <div className="absolute left-4 top-0 bottom-0 w-px bg-border" />

          <div className="space-y-4">
            {timelineActivities.length === 0 ? (
              // Fallback: show creation event if no activities
              <div className="relative flex gap-3 pl-1">
                <div
                  className={cn(
                    'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10'
                  )}
                >
                  {isManualCreation ? (
                    <UserPlus className="h-4 w-4 text-primary" />
                  ) : reservationSource === 'phone' ? (
                    <Phone className="h-4 w-4 text-primary" />
                  ) : (
                    <Globe className="h-4 w-4 text-primary" />
                  )}
                </div>
                <div className="flex-1 min-w-0 pt-0.5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium text-sm">{t('reservationCreated')}</p>
                      {reservationSource === 'phone' ? (
                        <Badge variant="info" className="h-4 px-1.5 py-0 text-[10px]">
                          <Phone className="h-2.5 w-2.5 mr-0.5" />
                          {tPages('voice.title')}
                        </Badge>
                      ) : (
                      <Badge
                        variant={isManualCreation ? 'progress' : 'success'}
                        className="h-4 px-1.5 py-0 text-[10px]"
                      >
                        {isManualCreation ? (
                          <>
                            <UserPlusSolidIcon className="h-2.5 w-2.5 mr-0.5" />
                            {t('sourceManual')}
                          </>
                        ) : (
                          <>
                            <GlobeSolidIcon className="h-2.5 w-2.5 mr-0.5" />
                            {t('sourceOnline')}
                          </>
                        )}
                      </Badge>
                      )}
                    </div>
                    <time className="text-xs text-muted-foreground">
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
            className="w-full mt-3 text-xs"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {isExpanded ? (
              t('activity.showLess')
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5 mr-1" />
                {t('activity.showAll', { count: timelineActivities.length })}
              </>
            )}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

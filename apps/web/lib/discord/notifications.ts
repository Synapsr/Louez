import { db } from '@louez/db'
import { discordLogs } from '@louez/db'
import { formatCurrency } from '@louez/utils'

import { sendDiscordNotification, type DiscordEmbed } from './client'
import type { NotificationEventType } from '@louez/types'
import { getConfiguredFormatLocale } from '@/lib/i18n/configured-format-locale'
import { formatStoreDate } from '@/lib/utils/store-date'

// Discord embed colors
const COLORS = {
  info: 0x3b82f6, // blue
  success: 0x22c55e, // green
  warning: 0xf59e0b, // amber
  error: 0xef4444, // red
}

interface DiscordNotificationContext {
  store: {
    id: string
    name: string
    discordWebhookUrl: string | null
    timezone: string | undefined
  }
  reservation?: {
    id: string
    number: string
    startDate: Date
    endDate: Date
    totalAmount: number
    currency?: string
  }
  customer?: {
    firstName: string
    lastName: string
    email: string
    phone?: string | null
  }
  payment?: {
    amount: number
    currency?: string
  }
}

/** The day a pickup or a return falls on, for the store. */
const formatDay = (date: Date, ctx: DiscordNotificationContext): string =>
  formatStoreDate(date, ctx.store.timezone, 'SHORT_DATE', getConfiguredFormatLocale().intl)

async function logDiscordNotification(
  storeId: string,
  eventType: NotificationEventType,
  reservationId?: string,
  status: 'sent' | 'failed' = 'sent',
  error?: string
) {
  try {
    await db.insert(discordLogs).values({
      storeId,
      reservationId,
      eventType,
      status,
      error,
    })
  } catch (e) {
    console.error('Failed to log Discord notification:', e)
  }
}

async function sendAndLog(
  ctx: DiscordNotificationContext,
  eventType: NotificationEventType,
  embed: DiscordEmbed
) {
  if (!ctx.store.discordWebhookUrl) return { success: false, error: 'No webhook configured' }

  const result = await sendDiscordNotification(ctx.store.discordWebhookUrl, {
    embeds: [embed],
  })

  await logDiscordNotification(
    ctx.store.id,
    eventType,
    ctx.reservation?.id,
    result.success ? 'sent' : 'failed',
    result.error
  )

  return result
}

export async function sendNewReservationDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation || !ctx.customer) return

  const embed: DiscordEmbed = {
    title: `Nouvelle demande #${ctx.reservation.number}`,
    color: COLORS.info,
    fields: [
      {
        name: 'Client',
        value: `${ctx.customer.firstName} ${ctx.customer.lastName}`,
        inline: true,
      },
      {
        name: 'Email',
        value: ctx.customer.email,
        inline: true,
      },
      {
        name: 'Dates',
        value: `${formatDay(ctx.reservation.startDate, ctx)} - ${formatDay(ctx.reservation.endDate, ctx)}`,
        inline: false,
      },
      {
        name: 'Montant',
        value: formatCurrency(ctx.reservation.totalAmount, ctx.reservation.currency),
        inline: true,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'reservation_new', embed)
}

export async function sendReservationConfirmedDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation || !ctx.customer) return

  const embed: DiscordEmbed = {
    title: `Réservation confirmée #${ctx.reservation.number}`,
    color: COLORS.success,
    fields: [
      {
        name: 'Client',
        value: `${ctx.customer.firstName} ${ctx.customer.lastName}`,
        inline: true,
      },
      {
        name: 'Dates',
        value: `${formatDay(ctx.reservation.startDate, ctx)} - ${formatDay(ctx.reservation.endDate, ctx)}`,
        inline: false,
      },
      {
        name: 'Montant',
        value: formatCurrency(ctx.reservation.totalAmount, ctx.reservation.currency),
        inline: true,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'reservation_confirmed', embed)
}

export async function sendReservationRejectedDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation || !ctx.customer) return

  const embed: DiscordEmbed = {
    title: `Réservation rejetée #${ctx.reservation.number}`,
    color: COLORS.error,
    fields: [
      {
        name: 'Client',
        value: `${ctx.customer.firstName} ${ctx.customer.lastName}`,
        inline: true,
      },
      {
        name: 'Dates',
        value: `${formatDay(ctx.reservation.startDate, ctx)} - ${formatDay(ctx.reservation.endDate, ctx)}`,
        inline: false,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'reservation_rejected', embed)
}

export async function sendReservationCancelledDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation || !ctx.customer) return

  const embed: DiscordEmbed = {
    title: `Réservation annulée #${ctx.reservation.number}`,
    color: COLORS.warning,
    fields: [
      {
        name: 'Client',
        value: `${ctx.customer.firstName} ${ctx.customer.lastName}`,
        inline: true,
      },
      {
        name: 'Dates',
        value: `${formatDay(ctx.reservation.startDate, ctx)} - ${formatDay(ctx.reservation.endDate, ctx)}`,
        inline: false,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'reservation_cancelled', embed)
}

export async function sendReservationPickedUpDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation || !ctx.customer) return

  const embed: DiscordEmbed = {
    title: `Équipement récupéré #${ctx.reservation.number}`,
    color: COLORS.success,
    fields: [
      {
        name: 'Client',
        value: `${ctx.customer.firstName} ${ctx.customer.lastName}`,
        inline: true,
      },
      {
        name: 'Retour prévu',
        value: formatDay(ctx.reservation.endDate, ctx),
        inline: true,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'reservation_picked_up', embed)
}

export async function sendReservationCompletedDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation || !ctx.customer) return

  const embed: DiscordEmbed = {
    title: `Réservation terminée #${ctx.reservation.number}`,
    color: COLORS.success,
    fields: [
      {
        name: 'Client',
        value: `${ctx.customer.firstName} ${ctx.customer.lastName}`,
        inline: true,
      },
      {
        name: 'Montant',
        value: formatCurrency(ctx.reservation.totalAmount, ctx.reservation.currency),
        inline: true,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'reservation_completed', embed)
}

export async function sendReminderPickupAdminDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation || !ctx.customer) return

  const embed: DiscordEmbed = {
    title: `Rappel : retrait à venir #${ctx.reservation.number}`,
    color: COLORS.info,
    fields: [
      {
        name: 'Client',
        value: `${ctx.customer.firstName} ${ctx.customer.lastName}`,
        inline: true,
      },
      {
        name: 'Retrait prévu',
        value: formatDay(ctx.reservation.startDate, ctx),
        inline: true,
      },
      {
        name: 'Montant',
        value: formatCurrency(ctx.reservation.totalAmount, ctx.reservation.currency),
        inline: true,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'reservation_reminder_pickup', embed)
}

export async function sendReminderReturnAdminDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation || !ctx.customer) return

  const embed: DiscordEmbed = {
    title: `Rappel : retour à venir #${ctx.reservation.number}`,
    color: COLORS.warning,
    fields: [
      {
        name: 'Client',
        value: `${ctx.customer.firstName} ${ctx.customer.lastName}`,
        inline: true,
      },
      {
        name: 'Retour prévu',
        value: formatDay(ctx.reservation.endDate, ctx),
        inline: true,
      },
      {
        name: 'Montant',
        value: formatCurrency(ctx.reservation.totalAmount, ctx.reservation.currency),
        inline: true,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'reservation_reminder_return', embed)
}

interface DigestLine {
  number: string
  customerName: string
  timeLabel: string
}

function formatDigestLines(lines: DigestLine[]): string {
  // Discord embed field values are capped at 1024 chars. Keep whole lines and
  // append an overflow marker rather than slicing mid-line and silently dropping.
  const rendered = lines.map((l) => `\`${l.timeLabel}\` #${l.number} — ${l.customerName}`)
  const out: string[] = []
  let length = 0
  for (let i = 0; i < rendered.length; i++) {
    const line = rendered[i]
    const remaining = rendered.length - i
    const marker = `… +${remaining} more`
    // Stop if adding this line would leave no room for an overflow marker.
    if (length + line.length + 1 > 1024 - (marker.length + 1) && remaining > 1) {
      out.push(marker)
      break
    }
    out.push(line)
    length += line.length + 1
  }
  return out.join('\n').slice(0, 1024)
}

export async function sendReminderDigestAdminDiscord(ctx: {
  store: { id: string; name: string; discordWebhookUrl: string | null }
  dateLabel: string
  pickupsLabel: string
  returnsLabel: string
  pickups: DigestLine[]
  returns: DigestLine[]
}): Promise<{ success: boolean; error?: string }> {
  if (!ctx.store.discordWebhookUrl) return { success: false, error: 'No webhook configured' }

  const fields: DiscordEmbed['fields'] = []
  if (ctx.pickups.length > 0) {
    fields.push({
      name: ctx.pickupsLabel,
      value: formatDigestLines(ctx.pickups),
      inline: false,
    })
  }
  if (ctx.returns.length > 0) {
    fields.push({
      name: ctx.returnsLabel,
      value: formatDigestLines(ctx.returns),
      inline: false,
    })
  }

  const embed: DiscordEmbed = {
    title: ctx.dateLabel,
    color: COLORS.info,
    fields,
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  const result = await sendDiscordNotification(ctx.store.discordWebhookUrl, { embeds: [embed] })

  try {
    await db.insert(discordLogs).values({
      storeId: ctx.store.id,
      eventType: 'admin_digest',
      status: result.success ? 'sent' : 'failed',
      error: result.error,
    })
  } catch (e) {
    console.error('Failed to log Discord digest notification:', e)
  }

  return result
}

export async function sendPaymentReceivedDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation || !ctx.payment) return

  const embed: DiscordEmbed = {
    title: `Paiement reçu #${ctx.reservation.number}`,
    color: COLORS.success,
    fields: [
      {
        name: 'Montant',
        value: formatCurrency(ctx.payment.amount, ctx.payment.currency),
        inline: true,
      },
      {
        name: 'Client',
        value: ctx.customer
          ? `${ctx.customer.firstName} ${ctx.customer.lastName}`
          : 'N/A',
        inline: true,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'payment_received', embed)
}

export async function sendPaymentFailedDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation) return

  const embed: DiscordEmbed = {
    title: `Échec de paiement #${ctx.reservation.number}`,
    color: COLORS.error,
    fields: [
      {
        name: 'Montant',
        value: ctx.payment
          ? formatCurrency(ctx.payment.amount, ctx.payment.currency)
          : formatCurrency(ctx.reservation.totalAmount, ctx.reservation.currency),
        inline: true,
      },
      {
        name: 'Client',
        value: ctx.customer
          ? `${ctx.customer.firstName} ${ctx.customer.lastName}`
          : 'N/A',
        inline: true,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'payment_failed', embed)
}

export async function sendPaymentDisputedDiscord(ctx: DiscordNotificationContext) {
  if (!ctx.reservation) return

  const embed: DiscordEmbed = {
    title: `Paiement contesté #${ctx.reservation.number}`,
    color: COLORS.error,
    fields: [
      {
        name: 'Montant contesté',
        value: ctx.payment
          ? formatCurrency(ctx.payment.amount, ctx.payment.currency)
          : formatCurrency(ctx.reservation.totalAmount, ctx.reservation.currency),
        inline: true,
      },
      {
        name: 'Client',
        value: ctx.customer
          ? `${ctx.customer.firstName} ${ctx.customer.lastName}`
          : 'N/A',
        inline: true,
      },
    ],
    timestamp: new Date().toISOString(),
    footer: { text: ctx.store.name },
  }

  return sendAndLog(ctx, 'payment_disputed', embed)
}

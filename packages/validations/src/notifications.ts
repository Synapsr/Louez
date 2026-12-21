import { z } from "zod";

import {
  CUSTOMER_NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_EVENT_TYPES,
  customerNotificationOffersSms,
  type NotificationEventType,
} from "@louez/types";

import { isPossiblePhoneNumberInput } from "./phone";

export const notificationChannelConfigSchema = z.object({
  email: z.boolean(),
  sms: z.boolean(),
  discord: z.boolean(),
  push: z.boolean(),
});

export const notificationSettingsSchema = z.object({
  reservation_new: notificationChannelConfigSchema,
  reservation_confirmed: notificationChannelConfigSchema,
  reservation_rejected: notificationChannelConfigSchema,
  reservation_cancelled: notificationChannelConfigSchema,
  reservation_picked_up: notificationChannelConfigSchema,
  reservation_completed: notificationChannelConfigSchema,
  reservation_reminder_pickup: notificationChannelConfigSchema,
  reservation_reminder_return: notificationChannelConfigSchema,
  payment_received: notificationChannelConfigSchema,
  payment_failed: notificationChannelConfigSchema,
  payment_disputed: notificationChannelConfigSchema,
  reminderSettings: z
    .object({
      pickupReminderHours: z.number().int().min(1).max(168),
      returnReminderHours: z.number().int().min(1).max(168),
      // Keep in sync with the NotificationSettings['reminderSettings'] type and
      // updateAdminReminderSettings — omitting these would silently strip the
      // admin delivery mode / digest hour if this schema is ever used to parse.
      mode: z.enum(["per_reservation", "daily_digest"]).optional(),
      digestHour: z.number().int().min(0).max(23).optional(),
    })
    .optional(),
});

export type NotificationSettingsInput = z.infer<typeof notificationSettingsSchema>;

export const discordWebhookSchema = z.object({
  webhookUrl: z
    .string()
    .url("Invalid URL format")
    .regex(
      /^https:\/\/discord\.com\/api\/webhooks\/\d+\/[\w-]+$/,
      "Invalid Discord webhook URL format",
    )
    .nullable(),
});

export type DiscordWebhookInput = z.infer<typeof discordWebhookSchema>;

export const ownerPhoneSchema = z.object({
  phone: z
    .string()
    .refine((value) => isPossiblePhoneNumberInput(value), {
      message: "Invalid phone number format",
    })
    .nullable(),
});

export type OwnerPhoneInput = z.infer<typeof ownerPhoneSchema>;

const notificationEventTypeSchema = z.custom<NotificationEventType>((value) =>
  NOTIFICATION_EVENT_TYPES.some((eventType) => eventType === value),
);

const customerNotificationEventTypeSchema = z.enum(CUSTOMER_NOTIFICATION_EVENT_TYPES);

export const updateSinglePreferenceSchema = z.object({
  eventType: notificationEventTypeSchema,
  channel: z.enum(["email", "sms", "discord", "push"]),
  enabled: z.boolean(),
});

export type UpdateSinglePreferenceInput = z.infer<typeof updateSinglePreferenceSchema>;

/** An event sent by e-mail only (the partial return's receipt) takes no SMS. */
const SMS_NOT_OFFERED = "This notification is sent by email only.";

export const updateCustomerPreferenceInputSchema = z
  .object({
    eventType: customerNotificationEventTypeSchema,
    channel: z.enum(["email", "sms"]),
    enabled: z.boolean(),
  })
  .refine(
    (input) =>
      !(input.channel === "sms" && input.enabled) || customerNotificationOffersSms(input.eventType),
    { message: SMS_NOT_OFFERED, path: ["channel"] },
  );

export type UpdateCustomerPreferenceInput = z.infer<typeof updateCustomerPreferenceInputSchema>;

/**
 * The longest SMS text a store may save: about three SMS. The text sent,
 * its variables filled in, is held to three segments too (apps/web
 * lib/sms/encoding.ts).
 */
export const SMS_TEMPLATE_MAX_LENGTH = 480;

/** An SMS text a store saves. */
export const smsTemplateTextSchema = z.string().max(SMS_TEMPLATE_MAX_LENGTH);

/** A template as stored. Saved before the SMS bound, one may be longer: it is read as it is. */
export const customerNotificationTemplateSchema = z.object({
  subject: z.string().optional(),
  emailMessage: z.string().optional(),
  smsMessage: z.string().optional(),
});

export const getCustomerTemplateInputSchema = z.object({
  eventType: customerNotificationEventTypeSchema,
});

export type GetCustomerTemplateInput = z.infer<typeof getCustomerTemplateInputSchema>;

export const updateCustomerTemplateInputSchema = z
  .object({
    eventType: customerNotificationEventTypeSchema,
    template: customerNotificationTemplateSchema.extend({
      smsMessage: smsTemplateTextSchema.optional(),
    }),
  })
  .refine(
    (input) =>
      input.template.smsMessage === undefined || customerNotificationOffersSms(input.eventType),
    { message: SMS_NOT_OFFERED, path: ["template", "smsMessage"] },
  );

export type UpdateCustomerTemplateInput = z.infer<typeof updateCustomerTemplateInputSchema>;

export const updateReminderSettingsInputSchema = z.object({
  pickupReminderHours: z.number().int().min(1).max(168),
  returnReminderHours: z.number().int().min(1).max(168),
});

export type UpdateReminderSettingsInput = z.infer<typeof updateReminderSettingsInputSchema>;

export const updateAdminReminderSettingsInputSchema = updateReminderSettingsInputSchema.extend({
  mode: z.enum(["per_reservation", "daily_digest"]).optional(),
  digestHour: z.number().int().min(0).max(23).optional(),
});

export type UpdateAdminReminderSettingsInput = z.infer<
  typeof updateAdminReminderSettingsInputSchema
>;

// ===== Web Push subscriptions =====

// Endpoints come from the browser's push service. Allowlist the known hosts so a
// crafted subscription can't turn the server-side web-push POST into an SSRF
// (same hardening pattern as the Discord webhook URL above).
const ALLOWED_PUSH_ENDPOINT_HOSTS = [
  ".googleapis.com", // FCM — Chrome, Edge, Brave, Opera, Samsung Internet
  ".push.apple.com", // Apple — Safari, iOS/iPadOS, macOS
  ".push.services.mozilla.com", // Firefox
  ".notify.windows.com", // WNS — legacy Edge
];

function isAllowedPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return ALLOWED_PUSH_ENDPOINT_HOSTS.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2048).refine(isAllowedPushEndpoint, "Unsupported push endpoint"),
  keys: z.object({
    p256dh: z.string().min(1).max(255),
    auth: z.string().min(1).max(255),
  }),
  userAgent: z.string().max(512).optional(),
});

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

export const unsubscribePushSchema = z.object({
  endpoint: z.string().url(),
});

export type UnsubscribePushInput = z.infer<typeof unsubscribePushSchema>;

/** Expo push token sent by the Louez native app (`ExponentPushToken[…]`). */
const EXPO_PUSH_TOKEN_PATTERN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/;
const NATIVE_INSTALLATION_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

/** Registers the native app's push token of this phone for the current store. */
export const registerNativePushSchema = z.object({
  token: z.string().max(255).regex(EXPO_PUSH_TOKEN_PATTERN, "Unsupported push token"),
  installationId: z.string().regex(NATIVE_INSTALLATION_ID_PATTERN),
  platform: z.enum(["ios", "android"]),
  deviceName: z.string().trim().max(120).nullish(),
  appVersion: z.string().trim().max(32),
  locale: z.string().trim().max(16).nullish(),
});

export type RegisterNativePushInput = z.infer<typeof registerNativePushSchema>;

/** Forgets every token of this phone for the current user (sign-out, notifications turned off). */
export const unregisterNativePushSchema = z.object({
  installationId: z.string().regex(NATIVE_INSTALLATION_ID_PATTERN),
});

export type UnregisterNativePushInput = z.infer<typeof unregisterNativePushSchema>;

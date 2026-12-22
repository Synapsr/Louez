import { db } from "@louez/db";
import {
  customerNotificationTemplateSchema,
  getCustomerTemplateInputSchema,
  pushSubscriptionSchema,
  registerNativePushSchema,
  unregisterNativePushSchema,
  unsubscribePushSchema,
  updateAdminReminderSettingsInputSchema,
  updateCustomerPreferenceInputSchema,
  updateCustomerTemplateInputSchema,
  updateReminderSettingsInputSchema,
  updateSinglePreferenceSchema,
} from "@louez/validations";
import { z } from "zod";

import { CUSTOMER_NOTIFICATION_EVENT_TYPES } from "@louez/types";

import { resourceLinksSchema } from "../../contracts/links";
import {
  ownerNotificationsWriteOutput,
  updateDiscordWebhookInput,
  updateOwnerPhoneInput,
  updateOwnerPhoneOutput,
} from "../../contracts/owner-notifications";
import { settingsLinks } from "../../platform/links";
import type { ProcedureScope } from "../../platform/permissions";
import type { ApiPorts } from "../../platform/ports";
import type { OwnerNotificationsPort } from "../../platform/ports/owner-notifications";
import { missingTransport, storeProcedure } from "../../platform/procedures";
import { dashboardProcedure, requirePermission } from "../../procedures";
import {
  ApiServiceError,
  getCustomerNotificationTemplate,
  listCustomerNotificationPreferences,
  updateAdminNotificationReminderSettings,
  updateCustomerNotificationPreference,
  updateCustomerNotificationTemplate,
  updateCustomerReminderSettings,
  updateSingleNotificationPreference,
} from "../../services";
import {
  listPushSubscriptions,
  subscribePush,
  unsubscribePush,
} from "../../services/push-notifications";
import {
  registerNativePushToken,
  unregisterNativePushToken,
} from "../../services/native-push-notifications";
import {
  testDiscordWebhook,
  updateDiscordWebhook,
  updateOwnerPhone,
} from "../../services/owner-notifications";
import { toORPCError } from "../../utils/orpc-error";
import { sessionStoreProcedure } from "./session-procedures";
import { settingsUpdated } from "./settings-context";

const successOutputSchema = z.object({ success: z.literal(true) });

const getSessionUserId = (userId: string | undefined) => {
  if (!userId) {
    throw new ApiServiceError("UNAUTHORIZED", "errors.unauthorized");
  }

  return userId;
};

// Register the current user's device for web push (per-device, upserted by
// endpoint). Which events actually push is decided by the store's
// notificationSettings; this just stores the delivery target.
const subscribe = dashboardProcedure
  .input(pushSubscriptionSchema)
  .handler(async ({ context, input }) => {
    try {
      return await subscribePush({
        db,
        userId: getSessionUserId(context.session.user?.id),
        storeId: context.store.id,
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        userAgent: input.userAgent,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const unsubscribe = dashboardProcedure
  .input(unsubscribePushSchema)
  .handler(async ({ context, input }) => {
    try {
      return await unsubscribePush({
        db,
        userId: getSessionUserId(context.session.user?.id),
        endpoint: input.endpoint,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

// Database errors can include the bound token and device name. Never pass
// those errors to the generic handler, which logs unexpected exceptions.
function nativePushError(error: unknown) {
  return toORPCError(
    error instanceof ApiServiceError
      ? error
      : new ApiServiceError("INTERNAL_SERVER_ERROR", "errors.internalServerError"),
  );
}

// Register the Louez native app's push token of this phone for the current
// user, whatever the store it is sent from, for as long as this session
// lasts. Same delivery rules as web push: the phone gets the events of every
// store the user belongs to, as each store's notificationSettings decide.
const registerNativePush = dashboardProcedure
  .input(registerNativePushSchema)
  .output(successOutputSchema)
  .handler(async ({ context, input }) => {
    try {
      const sessionId = context.session.sessionId;
      if (!sessionId) throw new ApiServiceError("UNAUTHORIZED", "errors.unauthorized");
      return await registerNativePushToken({
        db,
        userId: getSessionUserId(context.session.user?.id),
        sessionId,
        input,
      });
    } catch (error) {
      throw nativePushError(error);
    }
  });

const unregisterNativePush = dashboardProcedure
  .input(unregisterNativePushSchema)
  .output(successOutputSchema)
  .handler(async ({ context, input }) => {
    try {
      return await unregisterNativePushToken({
        db,
        userId: getSessionUserId(context.session.user?.id),
        installationId: input.installationId,
      });
    } catch (error) {
      throw nativePushError(error);
    }
  });

const list = dashboardProcedure.handler(async ({ context }) => {
  try {
    return await listPushSubscriptions({
      db,
      userId: getSessionUserId(context.session.user?.id),
    });
  } catch (error) {
    throw toORPCError(error);
  }
});

const updateSinglePreference = requirePermission("manage_settings")
  .input(updateSinglePreferenceSchema)
  .output(successOutputSchema)
  .handler(async ({ context, input }) => {
    try {
      return await updateSingleNotificationPreference({
        storeId: context.store.id,
        input,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const READ: ProcedureScope = { domain: "settings", level: "read" };
/** The dashboard lets only members who manage settings change them. */
const WRITE: ProcedureScope = { domain: "settings", level: "write", role: "manage_settings" };

const customerNotificationsOutput = z.object({
  events: z.array(
    z.object({
      event: z.enum(CUSTOMER_NOTIFICATION_EVENT_TYPES),
      enabled: z.boolean().describe("Whether the store sends this message at all."),
      email: z.boolean().describe("Sent by e-mail, when enabled."),
      sms: z.boolean().describe("Sent by SMS too, when enabled."),
      smsOffered: z
        .boolean()
        .describe("Whether SMS exists for this message: false for one sent by e-mail only."),
    }),
  ),
  links: resourceLinksSchema,
});

const EVENTS_SAID =
  "customer_request_received, customer_request_accepted, customer_request_rejected, customer_reservation_confirmed, customer_reservation_cancelled, customer_reminder_pickup, customer_reminder_return, customer_payment_requested, customer_deposit_authorization_requested, customer_quote_sent, customer_quote_accepted, and customer_partial_return (the receipt of a partial return, by e-mail only)";

const getCustomerPreferences = storeProcedure
  .meta({
    capability: "settings.getCustomerNotificationPreferences",
    scope: READ,
    mcp: {
      name: "settings_get_customer_notifications",
      title: "Get Customer Notifications",
      description: `The messages the store's customers get, each with whether it is sent, by e-mail and by SMS, and whether SMS is offered for it: ${EVENTS_SAID}. Its \`links\` hold the dashboard page of these settings, the URL to give the user.`,
      bundle: "settings",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "GET",
    path: "/settings/customer-notifications",
    description: `Lists the messages the store's customers get (\`events\`), each with whether it is sent (\`enabled\`), by e-mail and by SMS, and whether SMS is offered for it (\`smsOffered\`): ${EVENTS_SAID}. \`links.dashboard\` is the page of these settings in the Louez dashboard.`,
  })
  .input(z.object({}))
  .output(customerNotificationsOutput)
  .handler(async ({ context }) => ({
    events: await listCustomerNotificationPreferences(context.actor.storeId),
    links: settingsLinks(context.ports.urls, context.store, "notifications"),
  }));

const updateCustomerPreference = storeProcedure
  .meta({
    capability: "settings.updateCustomerNotificationPreference",
    scope: WRITE,
    mcp: {
      name: "settings_update_customer_notification",
      title: "Update Customer Notification",
      description: `Turn one message the store's customers get on or off, on one channel (email or sms): eventType is one of ${EVENTS_SAID}. Turning a channel on also turns the message on. SMS cannot be turned on for a message sent by e-mail only. Returns every message's setting and the \`links\` of these settings, the URL to give the user.`,
      bundle: "settings",
      effect: "overwrite",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/settings/customer-notifications/{eventType}",
    description: `Turns one message the store's customers get on or off, on one \`channel\` (\`email\` or \`sms\`), with \`enabled\`. \`eventType\` is one of ${EVENTS_SAID}. Turning a channel on also turns the message on. Turning SMS on for a message sent by e-mail only is refused with 400. Returns every message's setting, as \`GET /settings/customer-notifications\` does, and \`links.dashboard\`.`,
  })
  .input(updateCustomerPreferenceInputSchema)
  .output(customerNotificationsOutput)
  .handler(async ({ context, input }) => {
    try {
      await updateCustomerNotificationPreference({ storeId: context.actor.storeId, input });
    } catch (error) {
      throw toORPCError(error);
    }
    return {
      events: await listCustomerNotificationPreferences(context.actor.storeId),
      links: settingsLinks(context.ports.urls, context.store, "notifications"),
    };
  });

const getCustomerTemplate = dashboardProcedure
  .input(getCustomerTemplateInputSchema)
  .output(z.object({ template: customerNotificationTemplateSchema }))
  .handler(async ({ context, input }) => {
    try {
      return await getCustomerNotificationTemplate({
        storeId: context.store.id,
        input,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const updateCustomerTemplate = requirePermission("manage_settings")
  .input(updateCustomerTemplateInputSchema)
  .output(successOutputSchema)
  .handler(async ({ context, input }) => {
    try {
      return await updateCustomerNotificationTemplate({
        storeId: context.store.id,
        input,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const updateReminderSettings = requirePermission("manage_settings")
  .input(updateReminderSettingsInputSchema)
  .output(successOutputSchema)
  .handler(async ({ context, input }) => {
    try {
      return await updateCustomerReminderSettings({
        storeId: context.store.id,
        input,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

const updateAdminReminderSettings = requirePermission("manage_settings")
  .input(updateAdminReminderSettingsInputSchema)
  .output(successOutputSchema)
  .handler(async ({ context, input }) => {
    try {
      return await updateAdminNotificationReminderSettings({
        storeId: context.store.id,
        input,
      });
    } catch (error) {
      throw toORPCError(error);
    }
  });

// --- The store's own Discord channel and phone ---------------------------------

function ownerNotificationsPort(ports: ApiPorts): OwnerNotificationsPort {
  if (!ports.ownerNotifications) throw missingTransport();
  return ports.ownerNotifications;
}

const updateDiscordWebhookProcedure = sessionStoreProcedure("settings.updateDiscordWebhook", WRITE)
  .input(updateDiscordWebhookInput)
  .output(ownerNotificationsWriteOutput)
  .handler(async ({ context, input }) => {
    await updateDiscordWebhook(
      context.actor.storeId,
      input.webhookUrl,
      ownerNotificationsPort(context.ports),
    );
    settingsUpdated(context, "notifications");
    return { ok: true as const };
  });

const testDiscordWebhookProcedure = sessionStoreProcedure("settings.testDiscordWebhook", WRITE)
  .input(z.object({}))
  .output(ownerNotificationsWriteOutput)
  .handler(async ({ context }) => {
    await testDiscordWebhook(context.store, ownerNotificationsPort(context.ports));
    return { ok: true as const };
  });

const updateOwnerPhoneProcedure = sessionStoreProcedure("settings.updateOwnerPhone", WRITE)
  .input(updateOwnerPhoneInput)
  .output(updateOwnerPhoneOutput)
  .handler(async ({ context, input }) => {
    const phone = await updateOwnerPhone(
      context.actor.storeId,
      input.phone,
      ownerNotificationsPort(context.ports),
    );
    settingsUpdated(context, "notifications");
    return { phone };
  });

export const dashboardNotificationsRouter = {
  subscribe,
  unsubscribe,
  registerNativePush,
  unregisterNativePush,
  list,
  updateSinglePreference,
  getCustomerPreferences,
  updateCustomerPreference,
  getCustomerTemplate,
  updateCustomerTemplate,
  updateReminderSettings,
  updateAdminReminderSettings,
  updateDiscordWebhook: updateDiscordWebhookProcedure,
  testDiscordWebhook: testDiscordWebhookProcedure,
  updateOwnerPhone: updateOwnerPhoneProcedure,
};

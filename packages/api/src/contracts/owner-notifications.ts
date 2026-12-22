import { z } from "zod";

import { apiError } from "../platform/errors";

/** Where the store itself is notified: its Discord channel and its owner's phone. */

/** Null or blank disconnects the channel. */
export const updateDiscordWebhookInput = z.object({ webhookUrl: z.string().nullable() });
/** Null or blank removes the number. */
export const updateOwnerPhoneInput = z.object({ phone: z.string().nullable() });
/** The number as stored, in E.164. */
export const updateOwnerPhoneOutput = z.object({ phone: z.string().nullable() });
export const ownerNotificationsWriteOutput = z.object({ ok: z.literal(true) });

export const ownerNotificationsErrors = {
  webhookMalformed: () =>
    apiError("BAD_REQUEST", "DISCORD_WEBHOOK_MALFORMED", {
      message: "This is not a Discord webhook URL.",
      i18nKey: "errors.invalidWebhookUrl",
    }),
  webhookUnreachable: () =>
    apiError("BAD_REQUEST", "DISCORD_WEBHOOK_UNREACHABLE", {
      message: "Discord does not answer to this webhook.",
      i18nKey: "errors.discordWebhookInvalid",
    }),
  noWebhook: () =>
    apiError("CONFLICT", "DISCORD_WEBHOOK_MISSING", {
      message: "This store has no Discord webhook to test.",
      i18nKey: "errors.noDiscordWebhook",
    }),
  testFailed: () =>
    apiError("CONFLICT", "DISCORD_TEST_FAILED", {
      message: "Discord did not take the test message.",
      i18nKey: "errors.discordTestFailed",
    }),
  phoneInvalid: () =>
    apiError("BAD_REQUEST", "OWNER_PHONE_INVALID", {
      message: "This is not a phone number.",
      i18nKey: "errors.invalidPhoneNumber",
    }),
};

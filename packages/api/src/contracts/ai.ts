import { aiAdvisorSettingsSchema, aiPhoneSettingsSchema } from "@louez/validations";
import { z } from "zod";

import { apiError } from "../platform/errors";

/** The store's AI features, as the dashboard sets them up, and the assistant's conversations. */

export const aiWriteOutput = z.object({ ok: z.literal(true) });

// --- Settings -----------------------------------------------------------------

export const updateAdvisorSettingsInput = aiAdvisorSettingsSchema;
export type UpdateAdvisorSettingsInput = z.infer<typeof updateAdvisorSettingsInput>;

/**
 * The transfer number is free text here: the form only checks its shape, and
 * the save refuses one that is no real number with `phoneSettingsInvalid`.
 */
export const updatePhoneSettingsInput = aiPhoneSettingsSchema.extend({
  transferNumber: z.string().optional(),
});
export type UpdatePhoneSettingsInput = z.infer<typeof updatePhoneSettingsInput>;
/** `warning`: saved, but the number of the agent just turned off is still attached. */
export const updatePhoneSettingsOutput = z.object({
  warning: z.enum(["numberReleaseFailed"]).nullable(),
});
export type UpdatePhoneSettingsOutput = z.infer<typeof updatePhoneSettingsOutput>;

// --- Credits ------------------------------------------------------------------

export const createCreditTopupCheckoutInput = z.object({
  /** Index into the packs this instance sells. */
  packIndex: z.number(),
  locale: z.string(),
  /** The dashboard page Stripe returns to. */
  returnPath: z.string().optional(),
});
export type CreateCreditTopupCheckoutInput = z.infer<typeof createCreditTopupCheckoutInput>;
/** Null when Stripe gave no page to open. */
export const createCreditTopupCheckoutOutput = z.object({ url: z.string().nullable() });

export const updateCreditsAutoTopupInput = z.object({
  enabled: z.boolean(),
  thresholdCredits: z.number(),
  packIndex: z.number(),
});
export type UpdateCreditsAutoTopupInput = z.infer<typeof updateCreditsAutoTopupInput>;

// --- The voice agent's number ---------------------------------------------------

export const searchVoiceNumbersInput = z.object({
  /** ISO 3166 alpha-2. */
  country: z.string(),
  /** Digits: the area code in the US and Canada, any part of the number elsewhere. */
  numberFilter: z.string().optional(),
});
export type SearchVoiceNumbersInput = z.infer<typeof searchVoiceNumbersInput>;
export const searchVoiceNumbersOutput = z.object({
  numbers: z.array(
    z.object({
      phoneNumber: z.string(),
      friendlyName: z.string(),
      locality: z.string().nullable(),
      region: z.string().nullable(),
    }),
  ),
});
export type SearchVoiceNumbersOutput = z.infer<typeof searchVoiceNumbersOutput>;

export const voiceNumberInput = z.object({ phoneNumber: z.string() });
export const voiceNumberOutput = z.object({ e164: z.string() });
export const releaseVoiceNumberInput = z.object({});

// --- The assistant's conversations ----------------------------------------------

export const listChatsInput = z.object({});
export const chatSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  updatedAt: z.date(),
});
export type ChatSummary = z.infer<typeof chatSummarySchema>;
export const listChatsOutput = z.object({ chats: z.array(chatSummarySchema) });

export const getChatMessagesInput = z.object({ chatId: z.string().min(1).max(30) });
export const chatMessageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant", "system", "tool"]),
  content: z.string(),
  createdAt: z.date(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export const getChatMessagesOutput = z.object({ messages: z.array(chatMessageSchema) });

// --- Errors -------------------------------------------------------------------

export const aiErrors = {
  featureNotInPlan: () =>
    apiError("FORBIDDEN", "AI_FEATURE_NOT_IN_PLAN", {
      message: "This store's plan does not include this AI feature.",
      i18nKey: "errors.featureNotAvailable",
    }),
  phoneSettingsInvalid: () =>
    apiError("BAD_REQUEST", "AI_PHONE_SETTINGS_INVALID", {
      message: "The transfer number is not a valid phone number in international format (E.164).",
      i18nKey: "errors.invalidData",
    }),
  creditsDisabled: () =>
    apiError("FORBIDDEN", "AI_CREDITS_DISABLED", {
      message: "This instance does not sell AI credits.",
      i18nKey: "errors.featureNotAvailable",
    }),
  creditPackUnknown: () =>
    apiError("BAD_REQUEST", "AI_CREDIT_PACK_UNKNOWN", {
      message: "This instance sells no such pack of AI credits.",
    }),
  creditCheckoutFailed: () =>
    apiError("CONFLICT", "AI_CREDIT_CHECKOUT_FAILED", {
      message: "The payment page could not be opened. Nothing was charged.",
      retryable: true,
    }),
  creditsInsufficient: () =>
    apiError("CONFLICT", "AI_CREDITS_INSUFFICIENT", {
      message: "The store's AI credits do not cover the first month of the number.",
      i18nKey: "errors.insufficientAiCredits",
    }),
  telephonyNotConfigured: () =>
    apiError("CONFLICT", "TELEPHONY_NOT_CONFIGURED", {
      message: "This instance has no telephony provider configured.",
      i18nKey: "errors.telephonyNotConfigured",
    }),
  voiceNumberCountryInvalid: () =>
    apiError("BAD_REQUEST", "VOICE_NUMBER_COUNTRY_INVALID", {
      message: "The country must be an ISO 3166 alpha-2 code.",
      i18nKey: "errors.invalidData",
    }),
  voiceNumberSearchFailed: () =>
    apiError("CONFLICT", "VOICE_NUMBER_SEARCH_FAILED", {
      message: "The telephony provider could not list its numbers.",
      i18nKey: "errors.numberSearchFailed",
      retryable: true,
    }),
  voiceNumberInvalid: () =>
    apiError("BAD_REQUEST", "VOICE_NUMBER_INVALID", {
      message: "This is not a valid phone number in international format (E.164).",
      i18nKey: "errors.invalidPhoneNumber",
    }),
  voiceNumberAlreadyBound: () =>
    apiError("CONFLICT", "VOICE_NUMBER_ALREADY_BOUND", {
      message: "This store's voice agent already has a number. Release it first.",
      i18nKey: "errors.numberAlreadyBound",
    }),
  voiceNumberInUse: () =>
    apiError("CONFLICT", "VOICE_NUMBER_IN_USE", {
      message: "This number is already attached to a voice agent.",
      i18nKey: "errors.phoneNumberInUse",
    }),
  /**
   * The number is not attached, and one the provider had already sold goes back
   * to it; if that fails too, its row stays `pending` for a manual cleanup.
   */
  voiceNumberProvisioningFailed: () =>
    apiError("CONFLICT", "VOICE_NUMBER_PROVISIONING_FAILED", {
      message: "The number could not be rented. Choose another one.",
      i18nKey: "errors.provisioningFailed",
    }),
  noActiveVoiceNumber: () =>
    apiError("NOT_FOUND", "NO_ACTIVE_VOICE_NUMBER", {
      message: "This store's voice agent has no number.",
      i18nKey: "errors.noActiveNumber",
    }),
  voiceNumberReleaseFailed: () =>
    apiError("CONFLICT", "VOICE_NUMBER_RELEASE_FAILED", {
      message: "The telephony provider did not take the number back. It is still attached.",
      i18nKey: "errors.releaseFailed",
      retryable: true,
    }),
  chatNotFound: (id: string) =>
    apiError("NOT_FOUND", "AI_CHAT_NOT_FOUND", {
      message: `You have no conversation ${id} in this store.`,
      i18nKey: "errors.notFound",
      details: { id },
    }),
};

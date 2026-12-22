import { MAX_PASSWORD_LENGTH } from "@louez/auth/password-policy";
import {
  acquisitionSchema,
  profileSchema,
  reeentIntroSchema,
  uploadedImageFileNameSchema,
} from "@louez/validations";
import { z } from "zod";

import { apiError } from "../platform/errors";

/** The account's profile takes no argument: it is always the caller's own. */
export const getProfileInput = z.strictObject({});

/**
 * Who the connection acts for, for a client that keeps several accounts apart
 * (ChatGPT's profile tool): its contract takes `id`, and `name` only when
 * there is one, never null. No e-mail: the id tells accounts apart, the name
 * shows which one it is.
 */
export const getProfileOutput = z.strictObject({
  id: z.string().min(1).describe("The Louez account's id: stable, never reused."),
  name: z
    .string()
    .min(1)
    .optional()
    .describe("The name the user gave Louez; left out when they gave none."),
});

// --- What the user changes on their own account, from the dashboard ---------------

export const accountWriteOutput = z.object({ ok: z.literal(true) });

/** Left out keeps the photo, null removes it, a string is the avatar upload's key. */
const imageKey = uploadedImageFileNameSchema.nullable().optional();

export const updateAccountInfoInput = z.object({
  name: z.string().trim().min(2).max(255),
  imageKey,
});
export type UpdateAccountInfoInput = z.infer<typeof updateAccountInfoInput>;

/** The onboarding's profile step. */
export const updateProfileInput = profileSchema.extend({ imageKey });
export type UpdateProfileInput = z.infer<typeof updateProfileInput>;

/** The onboarding's « how did you hear about us », or `skipped`. */
export const saveAcquisitionChannelInput = acquisitionSchema;
export type SaveAcquisitionChannelInput = z.infer<typeof saveAcquisitionChannelInput>;

export const acknowledgeReeentIntroInput = reeentIntroSchema;
export type AcknowledgeReeentIntroInput = z.infer<typeof acknowledgeReeentIntroInput>;

/** The changed shortcuts only, by id. The app knows the ids and what a hotkey is. */
export const updateKeyboardShortcutsInput = z.object({
  overrides: z.record(z.string(), z.union([z.string(), z.array(z.string())]).optional()),
});
export type UpdateKeyboardShortcutsInput = z.infer<typeof updateKeyboardShortcutsInput>;

export const markWhatsNewSeenInput = z.object({ announcementIds: z.array(z.string()).max(100) });
export const dismissWhatsNewFeatureInput = z.object({ featureId: z.string().min(1).max(64) });

export const switchStoreInput = z.object({ storeId: z.string() });

/**
 * The length rule itself is Better Auth's, which answers with the precise code
 * (PASSWORD_TOO_SHORT / PASSWORD_TOO_LONG); the form applies the same bounds
 * first. The cap here only keeps an absurd payload away from the hasher.
 */
export const setPasswordInput = z.object({ newPassword: z.string().max(MAX_PASSWORD_LENGTH) });
export const removePasswordInput = z.object({});
export const revokePasswordAccessInput = z.object({});

export const accountErrors = {
  keyboardShortcutsInvalid: () =>
    apiError("BAD_REQUEST", "KEYBOARD_SHORTCUTS_INVALID", {
      message: "A shortcut is unknown, is not a valid hotkey, or is used twice.",
      i18nKey: "errors.invalidData",
    }),
  /** `details.authCode`: Better Auth's own code, which the dashboard has a message for, or null. */
  passwordRefused: (authCode: string | null) =>
    apiError("BAD_REQUEST", "PASSWORD_OPERATION_REFUSED", {
      message: "The password was not changed.",
      details: { authCode },
    }),
};

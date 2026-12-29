import { z } from "zod";

import { profileSchema } from "@louez/validations";

/**
 * What a step keeps of its unsaved answers in this tab, so a reload (a phone
 * that frees memory while its file picker is open) gives them back. It lives in
 * `sessionStorage`: the tab's own, and emptied with the rest when the session
 * signs out. Only the plain answers are kept, never a picked file or its local
 * `blob:` preview, which do not outlive the page.
 */

const KEY_PREFIX = "louez:onboarding-draft:";

/** One user's profile answers: another account on the same browser never reads them. */
export const profileDraftKey = (userId: string) => `${KEY_PREFIX}profile:${userId}`;

/** One user's look for one store. */
export const brandingDraftKey = (userId: string, storeId: string) =>
  `${KEY_PREFIX}branding:${userId}:${storeId}`;

export const profileDraftSchema = z.object({
  // Kept as typed, even too short to submit yet: the step validates on submit.
  name: z.string().max(255),
  businessType: profileSchema.shape.businessType.nullable(),
  productCategory: profileSchema.shape.productCategory,
  fleetSize: profileSchema.shape.fleetSize,
});

export const brandingDraftSchema = z.object({
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  theme: z.enum(["light", "dark"]),
});

export type ProfileDraft = z.infer<typeof profileDraftSchema>;
export type BrandingDraft = z.infer<typeof brandingDraftSchema>;

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

// Private browsing or a blocked site can refuse the storage itself.
const tabStorage = (): DraftStorage | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/** The saved answers, or null when there are none, or none that still pass `schema`. */
export function readStepDraft<T>(
  key: string,
  schema: z.ZodType<T>,
  storage: DraftStorage | null = tabStorage(),
): T | null {
  try {
    const raw = storage?.getItem(key);
    if (raw == null) return null;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Keeps the fields of `value` that `schema` knows, dropping any other. Answers
 * that do not pass, such as a color still being typed, leave the last kept ones.
 */
export function writeStepDraft<T>(
  key: string,
  schema: z.ZodType<T>,
  value: unknown,
  storage: DraftStorage | null = tabStorage(),
): void {
  const parsed = schema.safeParse(value);
  if (!parsed.success) return;
  try {
    storage?.setItem(key, JSON.stringify(parsed.data));
  } catch {
    // A full or refused storage only loses the draft.
  }
}

export function clearStepDraft(key: string, storage: DraftStorage | null = tabStorage()): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Nothing could be kept there either.
  }
}

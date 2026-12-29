import { z } from "zod";

import { profileSchema } from "@louez/validations";

/**
 * What a step keeps of its unsaved answers in this tab, so a reload (a phone
 * that frees memory while its file picker is open) gives them back. It lives in
 * `sessionStorage`: this tab's own, gone with it, and emptied when the session
 * signs out. Only the plain answers are kept, never a picked file or its local
 * `blob:` preview, which do not outlive the page.
 */

const KEY_PREFIX = "louez:onboarding-draft:";

/** One user's profile answers: another account on the same browser never reads them. */
export const profileDraftKey = (userId: string) => `${KEY_PREFIX}profile:${userId}`;

/** One user's look for one store. */
export const brandingDraftKey = (userId: string, storeId: string) =>
  `${KEY_PREFIX}branding:${userId}:${storeId}`;

// Every answer is optional: a draft holds what was given, each answer on its own.
export const profileDraftSchema = z.object({
  // Kept as typed, even too short to submit yet: the step validates on submit.
  name: z.string().max(255).optional(),
  businessType: profileSchema.shape.businessType.nullable().optional(),
  productCategory: profileSchema.shape.productCategory.optional(),
  fleetSize: profileSchema.shape.fleetSize.optional(),
});

export const brandingDraftSchema = z.object({
  primaryColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
  theme: z.enum(["light", "dark"]).optional(),
  // The store's saved logo was taken off: it must not come back with the store's look.
  logoRemoved: z.literal(true).optional(),
});

type DraftSchema = z.ZodObject<Record<string, z.ZodOptional<z.ZodType>>>;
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
export function readStepDraft<S extends DraftSchema>(
  key: string,
  schema: S,
  storage: DraftStorage | null = tabStorage(),
): z.infer<S> | null {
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
 * Keeps each answer of `value` that `schema` knows and accepts, on its own:
 * one that does not pass, such as a name too long, leaves the last one kept for
 * it and the others are still written. An answer left undefined is dropped, and
 * an empty draft is removed.
 */
export function writeStepDraft<S extends DraftSchema>(
  key: string,
  schema: S,
  value: { readonly [Field in keyof z.infer<S>]?: unknown },
  storage: DraftStorage | null = tabStorage(),
): void {
  if (!storage) return;
  const given = new Map<string, unknown>(Object.entries(value));
  const previous = new Map<string, unknown>(
    Object.entries(readStepDraft(key, schema, storage) ?? {}),
  );
  const kept: Record<string, unknown> = {};
  for (const [field, fieldSchema] of Object.entries(schema.shape)) {
    if (given.get(field) === undefined) continue;
    const parsed = fieldSchema.safeParse(given.get(field));
    if (parsed.success) kept[field] = parsed.data;
    else if (previous.get(field) !== undefined) kept[field] = previous.get(field);
  }
  try {
    if (Object.keys(kept).length === 0) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(kept));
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

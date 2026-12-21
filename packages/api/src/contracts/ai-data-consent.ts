import { z } from "zod";

/**
 * The features of the dashboard that send the user's data to an AI provider,
 * and the user's consent to it, per feature. The Louez app asks for it before
 * the first use (Apple's guideline 5.1.2(i)), and the server refuses the
 * feature to the app without it. A consent names the provider it was given
 * for: another provider asks again. Kept per user, on `users.ai_data_consents`,
 * so it holds on every device.
 *
 * - `assistant`: the dashboard's AI assistant and the storefront advisor's test
 *   chat: what the user writes and the store's data the tools read, sent to
 *   the instance's language model provider (`AI_PROVIDER`).
 * - `product-images`: the product photo enhancement: the photo, sent to OpenAI.
 *   Background removal runs on the instance's own server, and needs none.
 */
export const AI_DATA_FEATURES = ["assistant", "product-images"] as const;
export type AiDataFeature = (typeof AI_DATA_FEATURES)[number];

/** The providers a consent can name: those `lib/ai/provider.ts` and `lib/ai/image` call. */
export const AI_DATA_PROVIDERS = ["anthropic", "openai", "google"] as const;
export type AiDataProvider = (typeof AI_DATA_PROVIDERS)[number];

export const aiDataFeatureSchema = z.enum(AI_DATA_FEATURES);
export const aiDataProviderSchema = z.enum(AI_DATA_PROVIDERS);

const consentSchema = z.object({ provider: aiDataProviderSchema, grantedAt: z.string() });
export type AiDataConsent = z.infer<typeof consentSchema>;
export type AiDataConsents = Partial<Record<AiDataFeature, AiDataConsent>>;

/** A never-touched column, or a feature or provider retired since, reads as no consent. */
export const parseAiDataConsents = (value: unknown): AiDataConsents => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const consents: AiDataConsents = {};
  for (const feature of AI_DATA_FEATURES) {
    const parsed = consentSchema.safeParse((value as Record<string, unknown>)[feature]);
    if (parsed.success) consents[feature] = parsed.data;
  }
  return consents;
};

/** Whether the user agreed to send this feature's data to this provider. */
export const hasAiDataConsent = (
  consents: AiDataConsents,
  feature: AiDataFeature,
  provider: string,
): boolean => consents[feature]?.provider === provider;

export const setAiDataConsentInput = z.object({
  feature: aiDataFeatureSchema,
  /** The provider the disclosure named; the server checks it against its own when it is used. */
  provider: aiDataProviderSchema,
  /** `false` withdraws it. */
  granted: z.boolean(),
});

/** Every consent the user holds, after this change. */
export const setAiDataConsentOutput = z.object({
  consents: z.object({
    assistant: consentSchema.optional(),
    "product-images": consentSchema.optional(),
  }),
});

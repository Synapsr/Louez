import {
  AI_DATA_FEATURES,
  hasAiDataConsent,
  type AiDataConsents,
  type AiDataFeature,
  type AiDataProvider,
} from "@louez/api/contracts/ai-data-consent";

/** A feature that sends data to an AI provider, as the dashboard knows it. */
export interface AiDataFeatureState {
  /** Where its data goes on this instance. */
  provider: AiDataProvider;
  /** The user agreed to send it there. */
  granted: boolean;
}

/** The features this dashboard offers; one that is not set up is absent. */
export type AiDataConsentState = Partial<Record<AiDataFeature, AiDataFeatureState>>;

/** The providers' names, as the disclosure shows them: brands, never translated. */
export const AI_DATA_PROVIDER_NAMES: Record<AiDataProvider, string> = {
  anthropic: "Anthropic (Claude)",
  openai: "OpenAI",
  google: "Google (Gemini)",
};

/** The translation keys of each feature (`dashboard.aiDataConsent`). */
export const AI_DATA_FEATURE_KEYS: Record<AiDataFeature, "assistant" | "productImages"> = {
  assistant: "assistant",
  "product-images": "productImages",
};

/**
 * Whether the feature has to wait for the user's consent: only in the Louez
 * app, and only for a feature that is set up and not agreed to yet.
 */
export function aiDataConsentNeeded(
  required: boolean,
  features: AiDataConsentState,
  feature: AiDataFeature,
): boolean {
  return required && features[feature]?.granted === false;
}

/**
 * The features this dashboard offers, each with its provider and whether the
 * user agreed to it: a feature without a provider (not set up, a demo store)
 * is left out.
 */
export function aiDataConsentStateOf(
  consents: AiDataConsents,
  providers: Partial<Record<AiDataFeature, AiDataProvider | null>>,
): AiDataConsentState {
  const state: AiDataConsentState = {};
  for (const feature of AI_DATA_FEATURES) {
    const provider = providers[feature];
    if (provider)
      state[feature] = { provider, granted: hasAiDataConsent(consents, feature, provider) };
  }
  return state;
}

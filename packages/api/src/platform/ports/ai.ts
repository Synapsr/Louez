import type {
  CreateCreditTopupCheckoutInput,
  SearchVoiceNumbersInput,
  SearchVoiceNumbersOutput,
  UpdateAdvisorSettingsInput,
  UpdateCreditsAutoTopupInput,
  UpdatePhoneSettingsInput,
  UpdatePhoneSettingsOutput,
} from "../../contracts/ai";

/**
 * The store's AI features (apps/web lib/api/ai-port.ts): their plan checks, the
 * credits sold through Stripe and the telephony provider are the app's. Each
 * revalidates the pages it changes. Throws `aiErrors`.
 */
export interface AiPort {
  updateAdvisorSettings: (input: {
    store: { id: string; slug: string };
    settings: UpdateAdvisorSettingsInput;
  }) => Promise<void>;
  /** Turning the agent off also releases its number. */
  updatePhoneSettings: (input: {
    storeId: string;
    settings: UpdatePhoneSettingsInput;
  }) => Promise<UpdatePhoneSettingsOutput>;
  /** Opens a Stripe Checkout that sells one pack of credits. */
  createCreditTopupCheckout: (
    input: { storeId: string } & CreateCreditTopupCheckoutInput,
  ) => Promise<{ url: string | null }>;
  updateCreditsAutoTopup: (
    input: { storeId: string } & UpdateCreditsAutoTopupInput,
  ) => Promise<void>;
  /** Reads the provider's numbers; spends nothing. */
  searchVoiceNumbers: (
    input: { storeId: string } & SearchVoiceNumbersInput,
  ) => Promise<SearchVoiceNumbersOutput>;
  /** Buys the number, on the store's credits, and attaches it to the agent. */
  provisionVoiceNumber: (input: {
    storeId: string;
    phoneNumber: string;
  }) => Promise<{ e164: string }>;
  /** Attaches a number the store owns: nothing is bought. */
  linkVoiceNumber: (input: { storeId: string; phoneNumber: string }) => Promise<{ e164: string }>;
  releaseVoiceNumber: (input: { storeId: string }) => Promise<void>;
}

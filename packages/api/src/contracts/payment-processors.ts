import { z } from "zod";

import { PROCESSOR_KEYS } from "@louez/payments/manifests";

import { apiError } from "../platform/errors";

/**
 * The payment processors a store connects with its own key, as the dashboard's payment
 * settings show and change them (`@louez/payments`). Stripe Connect has its own
 * procedures (contracts/stripe-connect.ts): here it is only one of the choices.
 */

const processorKey = z.enum(PROCESSOR_KEYS);

export const paymentProcessorView = z.object({
  key: processorKey,
  name: z.string(),
  /** Its hosted page charges the store's currency. */
  chargesCurrency: z.boolean(),
  /** Businesses of the store's country can open an account; null when the store has none yet. */
  opensInCountry: z.boolean().nullable(),
  /** The store's key there; null while it has none. */
  connection: z
    .object({
      /** A test key takes no real money. */
      mode: z.enum(["live", "test"]),
      accountName: z.string().nullable(),
      /** The key's kind and last characters, such as `live_…9sXsM`. */
      keyHint: z.string(),
      /** The processor refused the key: no payment can be opened or read with it. */
      refused: z.boolean(),
      /** It takes the key, and refused the last page a customer asked for. */
      pageRefused: z.boolean(),
    })
    .nullable(),
});
export type PaymentProcessorView = z.infer<typeof paymentProcessorView>;

export const listPaymentProcessorsInput = z.object({});
export const listPaymentProcessorsOutput = z.object({
  /** What the store chose to open its payments with; `stripe_connect` while it chose nothing else. */
  chosen: z.enum(["stripe_connect", ...PROCESSOR_KEYS]),
  /** What it chose to take its deposits with; null for the one of its payments. */
  chosenForDeposits: processorKey.nullable(),
  currency: z.string(),
  /** Whether this Louez can keep a key: it needs its own encryption key. */
  canConnect: z.boolean(),
  processors: z.array(paymentProcessorView),
});
export type PaymentProcessorsView = z.infer<typeof listPaymentProcessorsOutput>;

export const connectPaymentProcessorInput = z.object({
  processor: processorKey,
  /** The fields the processor's manifest names. */
  credentials: z.record(z.string().max(40), z.string().max(500)),
  /** What it is connected for. A service for deposits alone never takes payments. */
  use: z.enum(["payments", "deposits"]).default("payments"),
});
/** `ready`: it takes the store's payments, or its deposits, from now. `pending`: something is left to do there. */
export const connectPaymentProcessorOutput = z.object({
  status: z.enum(["ready", "no_payment_method", "account_not_verified"]),
  mode: z.enum(["live", "test"]),
});

export const choosePaymentProcessorInput = z.object({
  processor: z.enum(["stripe_connect", ...PROCESSOR_KEYS]),
});
export const chooseDepositProcessorInput = z.object({
  /** Null: the one of its payments. */
  processor: processorKey.nullable(),
});
export const disconnectPaymentProcessorInput = z.object({ processor: processorKey });
export const paymentProcessorActionOutput = z.object({ success: z.literal(true) });

export const paymentProcessorErrors = {
  /** The instance has no INTEGRATION_ENCRYPTION_KEY: a key would have to be kept in clear. */
  notConfigured: () =>
    apiError("PRECONDITION_FAILED", "PAYMENT_PROCESSORS_NOT_CONFIGURED", {
      message:
        "This Louez cannot keep a processor's key: its host must set INTEGRATION_ENCRYPTION_KEY.",
      i18nKey: "errors.paymentProcessor.notConfigured",
    }),
  notOffered: () =>
    apiError("NOT_FOUND", "PAYMENT_PROCESSOR_NOT_OFFERED", {
      message: "This Louez does not offer that processor by key.",
      i18nKey: "errors.paymentProcessor.notConnected",
    }),
  currencyUnsupported: (name: string, currency: string) =>
    apiError("CONFLICT", "PAYMENT_PROCESSOR_CURRENCY", {
      message: `${name} does not charge ${currency}, the store's currency.`,
      i18nKey: "errors.paymentProcessor.currency",
      details: { currency },
    }),
  keyMalformed: () =>
    apiError("BAD_REQUEST", "PAYMENT_PROCESSOR_KEY_MALFORMED", {
      message: "That is not the shape of this processor's key.",
      i18nKey: "errors.paymentProcessor.keyMalformed",
    }),
  keyRefused: () =>
    apiError("CONFLICT", "PAYMENT_PROCESSOR_KEY_REFUSED", {
      message: "The processor refused the key: it is wrong, revoked, or lacks a permission.",
      i18nKey: "errors.paymentProcessor.keyRefused",
    }),
  unavailable: () =>
    apiError("INTERNAL_SERVER_ERROR", "PAYMENT_PROCESSOR_UNAVAILABLE", {
      message: "The processor did not answer. Try again in a moment.",
      i18nKey: "errors.paymentProcessor.unavailable",
      retryable: true,
    }),
  notConnected: () =>
    apiError("CONFLICT", "PAYMENT_PROCESSOR_NOT_CONNECTED", {
      message: "The store has nothing connected there that takes payments.",
      i18nKey: "errors.paymentProcessor.notConnected",
    }),
  /** The key works, and the account behind it takes no payment yet. */
  notReady: () =>
    apiError("CONFLICT", "PAYMENT_PROCESSOR_NOT_READY", {
      message:
        "The store's account there takes no payment yet: turn on a payment method, or finish its verification.",
      i18nKey: "errors.paymentProcessor.notReady",
    }),
  /** A customer may still pay on one of its pages: without the key, Louez would never know. */
  pagesOpen: () =>
    apiError("CONFLICT", "PAYMENT_PROCESSOR_PAGES_OPEN", {
      message:
        "A customer is paying there right now. Try again in a few minutes, once their page has closed.",
      i18nKey: "errors.paymentProcessor.pagesOpen",
    }),
};

import { z } from "zod";

import { type PaymentProcessor, ProcessorError } from "../contract";
import { callProcessor } from "../http";
import { PROCESSOR_MANIFESTS } from "../manifests";

const API = "https://api.stripe.com/v1/checkout/sessions";
const API_VERSION = "2025-12-15.clover";

/** Stripe refuses a page that closes less than 30 minutes from its own clock. */
const SHORTEST_LIFE_SECONDS = 31 * 60;

const session = z.object({
  id: z.string().min(1),
  status: z.string().nullable(),
  payment_status: z.string(),
  payment_intent: z.string().nullish(),
  amount_total: z.int().nullable(),
  currency: z.string().nullable(),
  url: z.url().nullish(),
});

const call = <Answer>(
  apiKey: string | undefined,
  method: "GET" | "POST",
  path: string,
  answer: z.ZodType<Answer>,
  form?: Record<string, string>,
) =>
  callProcessor(
    {
      processor: "stripe",
      method,
      url: `${API}${path}`,
      authorization: `Bearer ${apiKey ?? ""}`,
      headers: { "Stripe-Version": API_VERSION },
      ...(form ? { body: { form } } : {}),
    },
    answer,
  );

export const stripe: PaymentProcessor = {
  manifest: PROCESSOR_MANIFESTS.stripe,

  async checkAccount({ apiKey }) {
    // An empty create is refused for what it lacks by a key that may write, and for the
    // permission by one that may not: nothing is opened either way.
    try {
      await call(apiKey, "POST", "", z.unknown(), {});
    } catch (error) {
      if (!(error instanceof ProcessorError) || error.kind !== "refused") throw error;
    }
    return {
      mode: /^[rs]k_test_/.test(apiKey ?? "") ? "test" : "live",
      name: null,
      pending: null,
    };
  },

  async createCheckout({ apiKey }, input) {
    const soonest = Math.floor(Date.now() / 1000) + SHORTEST_LIFE_SECONDS;
    const created = await call(apiKey, "POST", "", session, {
      mode: "payment",
      "payment_method_types[0]": "card",
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": input.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(input.amountMinor),
      "line_items[0][price_data][product_data][name]": input.description,
      customer_email: input.customer.email,
      client_reference_id: input.reference,
      success_url: input.returnUrl,
      cancel_url: input.cancelUrl,
      expires_at: String(Math.max(soonest, Math.floor(input.expiresAt.getTime() / 1000))),
      "metadata[louezPaymentId]": input.reference,
      "payment_intent_data[description]": input.description,
    });
    if (!created.url)
      throw new ProcessorError("unavailable", "stripe: a session came with no page");
    return { checkoutId: created.id, url: created.url };
  },

  async readCheckout({ apiKey }, checkoutId) {
    const read = await call(apiKey, "GET", `/${encodeURIComponent(checkoutId)}`, session);
    if (read.payment_status === "paid") {
      if (!read.payment_intent || read.amount_total === null || !read.currency) {
        throw new ProcessorError("unavailable", "stripe: a paid session names no payment");
      }
      return {
        state: "paid",
        payment: {
          id: read.payment_intent,
          amountMinor: read.amount_total,
          currency: read.currency.toUpperCase(),
          paidAt: null,
        },
      };
    }
    if (read.status === "expired") return { state: "closed" };
    return { state: "open", url: read.url ?? null };
  },

  async closeCheckout({ apiKey }, checkoutId) {
    await call(apiKey, "POST", `/${encodeURIComponent(checkoutId)}/expire`, z.unknown(), {});
  },
};

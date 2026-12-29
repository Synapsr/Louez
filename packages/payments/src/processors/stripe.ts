import { z } from "zod";

import { type CheckoutState, type PaymentProcessor, ProcessorError } from "../contract";
import { callProcessor } from "../http";
import { stripeManifest } from "./stripe.manifest";

const API = "https://api.stripe.com/v1";
const SESSIONS = "/checkout/sessions";
const API_VERSION = "2025-12-15.clover";

/** Stripe refuses a page that closes less than 30 minutes from its own clock. */
const SHORTEST_LIFE_SECONDS = 31 * 60;

/** How long most cards keep a hold made online, for one whose date Stripe does not say. */
const HOLD_DAYS = 7;

const session = z.object({
  id: z.string().min(1),
  status: z.string().nullable(),
  payment_status: z.string(),
  payment_intent: z.string().nullish(),
  amount_total: z.int().nullable(),
  currency: z.string().nullable(),
  url: z.url().nullish(),
});

const paymentIntent = z.object({
  id: z.string().min(1),
  status: z.string(),
  amount: z.int(),
  amount_received: z.int(),
  currency: z.string(),
  latest_charge: z
    .object({
      payment_method_details: z
        .object({ card: z.object({ capture_before: z.int().nullish() }).nullish() })
        .nullish(),
    })
    .nullish()
    .catch(null),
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

const sessionPath = (checkoutId: string) => `${SESSIONS}/${encodeURIComponent(checkoutId)}`;
const intentPath = (id: string) => `/payment_intents/${encodeURIComponent(id)}`;

/** A call that must be refused for what it lacks: only a key that may make it gets there. */
async function mayCall(apiKey: string | undefined, path: string): Promise<void> {
  try {
    await call(apiKey, "POST", path, z.unknown(), {});
  } catch (error) {
    if (!(error instanceof ProcessorError) || error.kind !== "refused") throw error;
  }
}

const readIntent = (apiKey: string | undefined, id: string) =>
  call(apiKey, "GET", `${intentPath(id)}?expand[]=latest_charge`, paymentIntent);

/**
 * A session done and not paid: the customer's card holds the amount, or Stripe has yet to
 * say. A hold given up since is over, like its page.
 */
async function readHeldSession(apiKey: string | undefined, id: string): Promise<CheckoutState> {
  const intent = await readIntent(apiKey, id);
  if (intent.status === "canceled") return { state: "closed" };
  if (intent.status !== "requires_capture") return { state: "open", url: null };
  const before = intent.latest_charge?.payment_method_details?.card?.capture_before;
  return {
    state: "held",
    hold: {
      id: intent.id,
      amountMinor: intent.amount,
      currency: intent.currency.toUpperCase(),
      expiresAt: new Date(before ? before * 1000 : Date.now() + HOLD_DAYS * 86_400_000),
    },
  };
}

export const stripe: PaymentProcessor = {
  manifest: stripeManifest,

  async checkAccount({ apiKey }) {
    // An empty page, and a hold that does not exist: nothing is opened nor taken.
    await mayCall(apiKey, SESSIONS);
    await mayCall(apiKey, `${intentPath("pi_louez_key_check")}/cancel`);
    return {
      mode: /^[rs]k_test_/.test(apiKey ?? "") ? "test" : "live",
      name: null,
      pending: null,
    };
  },

  async createCheckout({ apiKey }, input) {
    const soonest = Math.floor(Date.now() / 1000) + SHORTEST_LIFE_SECONDS;
    const created = await call(apiKey, "POST", SESSIONS, session, {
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
      ...(input.hold ? { "payment_intent_data[capture_method]": "manual" } : {}),
    });
    if (!created.url)
      throw new ProcessorError("unavailable", "stripe: a session came with no page");
    return { checkoutId: created.id, url: created.url };
  },

  async readCheckout({ apiKey }, checkoutId) {
    const read = await call(apiKey, "GET", sessionPath(checkoutId), session);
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
    if (read.status === "complete" && read.payment_intent) {
      return readHeldSession(apiKey, read.payment_intent);
    }
    return { state: "open", url: read.url ?? null };
  },

  async closeCheckout({ apiKey }, checkoutId) {
    await call(apiKey, "POST", `${sessionPath(checkoutId)}/expire`, z.unknown(), {});
  },

  holds: {
    async read({ apiKey }, { holdId }) {
      const intent = await readIntent(apiKey, holdId);
      if (intent.status === "succeeded") {
        return { state: "captured", amountMinor: intent.amount_received };
      }
      return { state: intent.status === "canceled" ? "released" : "held" };
    },

    async capture({ apiKey }, { holdId }, amountMinor) {
      await call(apiKey, "POST", `${intentPath(holdId)}/capture`, z.unknown(), {
        amount_to_capture: String(amountMinor),
      });
    },

    async release({ apiKey }, { holdId }) {
      await call(apiKey, "POST", `${intentPath(holdId)}/cancel`, z.unknown(), {});
    },
  },
};

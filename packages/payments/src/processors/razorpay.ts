import { z } from "zod";

import {
  type PaymentProcessor,
  type ProcessorCredentials,
  ProcessorError,
  type ProcessorPayment,
} from "../contract";
import { callProcessor } from "../http";
import { PROCESSOR_MANIFESTS } from "../manifests";

const API = "https://api.razorpay.com/v1/payment_links";

/** Razorpay refuses a page that closes less than 15 minutes from its own clock. */
const SHORTEST_LIFE_SECONDS = 16 * 60;

const paymentLink = z.object({
  id: z.string().min(1),
  status: z.string(),
  amount_paid: z.int(),
  currency: z.string(),
  short_url: z.url(),
  payments: z
    .array(
      z.object({
        payment_id: z.string(),
        status: z.string(),
        created_at: z.int().nullish(),
      }),
    )
    .nullish(),
});

const authorization = ({ keyId, keySecret }: ProcessorCredentials) =>
  `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;

const call = <Answer>(
  credentials: ProcessorCredentials,
  method: "GET" | "POST",
  path: string,
  answer: z.ZodType<Answer>,
  json?: unknown,
) =>
  callProcessor(
    {
      processor: "razorpay",
      method,
      url: `${API}${path}`,
      authorization: authorization(credentials),
      ...(json === undefined ? {} : { body: { json } }),
    },
    answer,
  );

/** The money of a paid link: Louez opens links that take one payment, in full. */
function paidBy(link: z.infer<typeof paymentLink>): ProcessorPayment {
  const captured = link.payments?.find(({ status }) => status === "captured");
  if (!captured) throw new ProcessorError("unavailable", "razorpay: a paid link names no payment");
  return {
    id: captured.payment_id,
    amountMinor: link.amount_paid,
    currency: link.currency.toUpperCase(),
    paidAt: captured.created_at ? new Date(captured.created_at * 1000) : null,
  };
}

export const razorpay: PaymentProcessor = {
  manifest: PROCESSOR_MANIFESTS.razorpay,

  async checkAccount(credentials) {
    // Razorpay names no account to a key: reading its payment links proves the pair.
    await call(credentials, "GET", "?count=1", z.object({ payment_links: z.array(z.unknown()) }));
    return {
      mode: credentials.keyId?.startsWith("rzp_test_") ? "test" : "live",
      name: null,
      pending: null,
    };
  },

  async createCheckout(credentials, input) {
    const soonest = Math.floor(Date.now() / 1000) + SHORTEST_LIFE_SECONDS;
    const link = await call(credentials, "POST", "", paymentLink, {
      amount: input.amountMinor,
      currency: input.currency,
      accept_partial: false,
      expire_by: Math.max(soonest, Math.floor(input.expiresAt.getTime() / 1000)),
      reference_id: input.reference,
      description: input.description,
      customer: { name: input.customer.name, email: input.customer.email },
      // Louez writes to the customer itself.
      notify: { sms: false, email: false },
      reminder_enable: false,
      callback_url: input.returnUrl,
      callback_method: "get",
    });
    return { checkoutId: link.id, url: link.short_url };
  },

  async readCheckout(credentials, checkoutId) {
    const link = await call(credentials, "GET", `/${encodeURIComponent(checkoutId)}`, paymentLink);
    switch (link.status) {
      case "paid":
        return { state: "paid", payment: paidBy(link) };
      case "expired":
      case "cancelled":
        return { state: "closed" };
      default:
        return { state: "open", url: link.short_url };
    }
  },

  async closeCheckout(credentials, checkoutId) {
    await call(credentials, "POST", `/${encodeURIComponent(checkoutId)}/cancel`, z.unknown());
  },
};

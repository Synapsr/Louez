import { z } from "zod";

import { fromDecimal, toDecimal } from "../amounts";
import {
  type PaymentProcessor,
  ProcessorError,
  type ProcessorPayment,
  type ProcessorRefund,
} from "../contract";
import { callProcessor } from "../http";
import { sumupManifest } from "./sumup.manifest";

const API = "https://api.sumup.com";

/** The two clocks differ, and an attempt begun just before a checkout's date ends after it. */
const LAST_ATTEMPT_MS = 5 * 60 * 1000;

const membershipsAnswer = z.object({
  items: z.array(
    z.object({
      resource: z.object({
        id: z.string().min(1),
        name: z.string(),
        attributes: z.object({ sandbox: z.unknown() }).partial().nullish(),
      }),
    }),
  ),
});
const merchantAnswer = z.object({
  default_currency: z.string(),
  sandbox: z.boolean().nullish(),
});
const checkoutAnswer = z.object({
  id: z.string().min(1),
  status: z.string(),
  valid_until: z.string().nullish(),
  hosted_checkout_url: z.url().nullish(),
  transactions: z
    .array(
      z.object({
        id: z.string().nullish(),
        transaction_code: z.string().nullish(),
        status: z.string().nullish(),
        amount: z.number().nullish(),
        currency: z.string().nullish(),
        timestamp: z.string().nullish(),
      }),
    )
    .nullish(),
});
type Checkout = z.infer<typeof checkoutAnswer>;
const transactionAnswer = z.object({
  currency: z.string(),
  events: z
    .array(
      z.object({
        id: z.int(),
        type: z.string(),
        status: z.string(),
        amount: z.number(),
      }),
    )
    .nullish(),
});

const call = <Answer>(
  apiKey: string | undefined,
  method: "GET" | "POST" | "DELETE",
  path: string,
  answer: z.ZodType<Answer>,
  json?: unknown,
) =>
  callProcessor(
    {
      processor: "sumup",
      method,
      url: `${API}${path}`,
      authorization: `Bearer ${apiKey ?? ""}`,
      ...(json === undefined ? {} : { body: { json } }),
    },
    answer,
  );

/**
 * The merchant account the key opens. A key lists every account of the person who made it:
 * a sandbox steps aside for the real one, and between two real ones Louez does not guess
 * whose money it is.
 */
async function merchantOf(apiKey: string | undefined): Promise<{ code: string; name: string }> {
  const { items } = await call(
    apiKey,
    "GET",
    "/v0.1/memberships?kind=merchant&status=accepted&limit=25",
    membershipsAnswer,
  );
  const real = items.filter(({ resource }) => resource.attributes?.sandbox !== true);
  const [merchant, another] = items.length === 1 ? items : real;
  if (!merchant || another) {
    throw new ProcessorError("refused", `sumup: the key opens ${items.length} merchant accounts`);
  }
  return { code: merchant.resource.id, name: merchant.resource.name };
}

/** What the customer paid, null when nothing was. Refunded since, it was still taken. */
function takenBy({ status, transactions }: Checkout): ProcessorPayment | null {
  const taken = transactions?.find(
    (transaction) => transaction.status === "SUCCESSFUL" || transaction.status === "REFUNDED",
  );
  if (!taken && status !== "PAID") return null;
  // The code is what the store's dashboard shows and searches.
  if (!taken?.transaction_code || !taken.currency || typeof taken.amount !== "number") {
    throw new ProcessorError("unavailable", "sumup: a paid checkout names no payment");
  }
  return {
    id: taken.transaction_code,
    amountMinor: fromDecimal(taken.amount, taken.currency),
    currency: taken.currency.toUpperCase(),
    paidAt: taken.timestamp ? new Date(taken.timestamp) : null,
  };
}

/**
 * Whether no attempt can start any more. `FAILED` only speaks of the last one: the page
 * offers another, until the checkout's date.
 */
function isOver({ status, valid_until }: Checkout): boolean {
  if (status === "EXPIRED") return true;
  if (status !== "FAILED" || !valid_until) return false;
  return Date.parse(valid_until) + LAST_ATTEMPT_MS < Date.now();
}

const readCheckout = (apiKey: string | undefined, checkoutId: string) =>
  call(apiKey, "GET", `/v0.1/checkouts/${encodeURIComponent(checkoutId)}`, checkoutAnswer);

/** An amount in SumUp's own minor units: a forint and a Colombian peso have no cents there. */
const sumupMinor = (minor: number, currency: string) =>
  sumupManifest.wholeUnits?.has(currency) ? minor / 100 : minor;

const REFUND_STATES: Readonly<Record<string, ProcessorRefund["state"]>> = {
  REFUNDED: "given",
  SUCCESSFUL: "given",
  FAILED: "failed",
};

export const sumup: PaymentProcessor = {
  manifest: sumupManifest,

  async checkAccount({ apiKey }, currency) {
    const { code, name } = await merchantOf(apiKey);
    const merchant = await call(
      apiKey,
      "GET",
      `/v1/merchants/${encodeURIComponent(code)}`,
      merchantAnswer,
    );
    return {
      mode: merchant.sandbox ? "test" : "live",
      name: name || null,
      // SumUp takes payments in the account's own currency.
      pending: merchant.default_currency === currency.toUpperCase() ? null : "no_payment_method",
    };
  },

  async createCheckout({ apiKey }, input) {
    const { code } = await merchantOf(apiKey);
    let checkout: Checkout;
    try {
      checkout = await call(apiKey, "POST", "/v0.1/checkouts", checkoutAnswer, {
        checkout_reference: input.reference,
        amount: Number(toDecimal(input.amountMinor, input.currency)),
        currency: input.currency,
        merchant_code: code,
        description: input.description,
        hosted_checkout: { enabled: true },
        redirect_url: input.returnUrl,
        // Where SumUp writes that the checkout changed: the customer never goes there.
        ...(input.webhookUrl ? { return_url: input.webhookUrl } : {}),
        valid_until: input.expiresAt.toISOString(),
      });
    } catch (error) {
      // The key was accepted just before: this 403 is an account SumUp does not let take
      // payments online (`checkout_payments_not_allowed`).
      if (error instanceof ProcessorError && error.kind === "unauthorized") {
        throw new ProcessorError("refused", error.message);
      }
      throw error;
    }
    const url = checkout.hosted_checkout_url;
    if (!url) throw new ProcessorError("unavailable", "sumup: a checkout came with no page");
    return { checkoutId: checkout.id, url };
  },

  async readCheckout({ apiKey }, checkoutId) {
    const checkout = await readCheckout(apiKey, checkoutId);
    const payment = takenBy(checkout);
    if (payment) return { state: "paid", payment };
    const over = isOver(checkout);
    const settling = checkout.transactions?.some(({ status }) => status === "PENDING") ?? false;
    if (over && !settling) return { state: "closed" };
    return { state: "open", url: over ? null : (checkout.hosted_checkout_url ?? null) };
  },

  async closeCheckout({ apiKey }, checkoutId) {
    await call(apiKey, "DELETE", `/v0.1/checkouts/${encodeURIComponent(checkoutId)}`, z.unknown());
  },

  refunds: {
    async give({ apiKey }, { checkoutId, paymentId, amountMinor, currency }) {
      const [{ code }, { transactions }] = await Promise.all([
        merchantOf(apiKey),
        readCheckout(apiKey, checkoutId),
      ]);
      // A refund takes the transaction's other id, which the store never sees.
      const id = transactions?.find(({ transaction_code }) => transaction_code === paymentId)?.id;
      if (!id) throw new ProcessorError("unavailable", "sumup: a checkout lost its payment");
      const path = `/v1.0/merchants/${encodeURIComponent(code)}/payments/${encodeURIComponent(id)}/refunds`;
      try {
        await call(apiKey, "POST", path, z.unknown(), {
          amount: sumupMinor(amountMinor, currency),
        });
      } catch (error) {
        // The key was accepted just before: this 403 is about the refund.
        if (error instanceof ProcessorError && error.kind === "unauthorized") {
          throw new ProcessorError("refused", error.message);
        }
        throw error;
      }
    },

    async list({ apiKey }, { paymentId }) {
      const { code } = await merchantOf(apiKey);
      const { events, currency } = await call(
        apiKey,
        "GET",
        `/v2.1/merchants/${encodeURIComponent(code)}/transactions?transaction_code=${encodeURIComponent(paymentId)}`,
        transactionAnswer,
      );
      return (events ?? [])
        .filter(({ type }) => type === "REFUND")
        .map(({ id, status, amount }) => ({
          id: String(id),
          amountMinor: fromDecimal(amount, currency),
          state: REFUND_STATES[status] ?? "pending",
        }));
    },
  },
};

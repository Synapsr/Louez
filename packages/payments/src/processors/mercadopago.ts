import { z } from "zod";

import { fromDecimal, toDecimal } from "../amounts";
import {
  type PaymentProcessor,
  ProcessorError,
  type ProcessorPayment,
  type ProcessorRefund,
} from "../contract";
import { callProcessor } from "../http";
import { mercadopagoManifest } from "./mercadopago.manifest";

const API = "https://api.mercadopago.com";

/** An account belongs to one country, and only charges its currency. */
const COUNTRIES: Readonly<Record<string, { readonly site: string; readonly host: string }>> = {
  ARS: { site: "MLA", host: "www.mercadopago.com.ar" },
  BRL: { site: "MLB", host: "www.mercadopago.com.br" },
  CLP: { site: "MLC", host: "www.mercadopago.cl" },
  COP: { site: "MCO", host: "www.mercadopago.com.co" },
  MXN: { site: "MLM", host: "www.mercadopago.com.mx" },
  PEN: { site: "MPE", host: "www.mercadopago.com.pe" },
  UYU: { site: "MLU", host: "www.mercadopago.com.uy" },
};

/**
 * The types that answer while the customer is there. The others are paid later: a voucher
 * or a cash machine (Boleto, OXXO, Rapipago, Efecty), and the credit of Mercado Pago.
 */
const INSTANT_TYPES: ReadonlySet<string> = new Set([
  "account_money",
  "credit_card",
  "debit_card",
  "digital_wallet",
  "prepaid_card",
]);
/** Pix and PSE answer at once too. A SPEI transfer, in Mexico, may take two hours. */
const INSTANT_TRANSFERS: ReadonlySet<string> = new Set(["BRL", "COP"]);

/** The states of a payment that took the money, whether or not it was given back since. */
const TAKEN: ReadonlySet<string> = new Set(["processed", "refunded", "charged_back"]);

const userAnswer = z.object({
  nickname: z.string().nullish(),
  site_id: z.string(),
  tags: z.array(z.string()).nullish(),
});
const methodsAnswer = z.array(z.object({ payment_type_id: z.string() }));
const orderAnswer = z.object({
  id: z.string().min(1),
  status: z.string(),
  currency: z.string(),
  checkout_url: z.url().nullish(),
  transactions: z
    .object({
      payments: z
        .array(z.object({ id: z.string().min(1), status: z.string(), amount: z.string() }))
        .nullish(),
      refunds: z
        .array(z.object({ id: z.string().min(1), status: z.string(), amount: z.string() }))
        .nullish(),
    })
    .nullish(),
});
type Order = z.infer<typeof orderAnswer>;

const call = <Answer>(
  accessToken: string | undefined,
  method: "GET" | "POST",
  path: string,
  answer: z.ZodType<Answer>,
  { idempotencyKey, json }: { idempotencyKey?: string; json?: unknown } = {},
) =>
  callProcessor(
    {
      processor: "mercadopago",
      method,
      url: `${API}${path}`,
      authorization: `Bearer ${accessToken ?? ""}`,
      ...(idempotencyKey ? { headers: { "X-Idempotency-Key": idempotencyKey } } : {}),
      ...(json === undefined ? {} : { body: { json } }),
    },
    answer,
  );

/** The types of the account's country a page must not offer. */
async function slowTypes(accessToken: string | undefined, currency: string): Promise<string[]> {
  try {
    const methods = await call(accessToken, "GET", "/v1/payment_methods", methodsAnswer);
    const types = new Set(methods.map(({ payment_type_id }) => payment_type_id));
    return [...types].filter(
      (type) =>
        !INSTANT_TYPES.has(type) && !(type === "bank_transfer" && INSTANT_TRANSFERS.has(currency)),
    );
  } catch (error) {
    // This call holds nothing but the token: Mercado Pago answers 400 to a wrong one.
    if (error instanceof ProcessorError && error.kind === "refused") {
      throw new ProcessorError("unauthorized", error.message);
    }
    throw error;
  }
}

/**
 * The page of an order. Mercado Pago says it when the order is made and not when it is
 * read, so it is written as its documentation does for each country.
 */
function pageOf({ id, currency, checkout_url }: Order): string | null {
  if (checkout_url) return checkout_url;
  const host = COUNTRIES[currency]?.host;
  return host ? `https://${host}/checkout/v1/redirect?order_id=${encodeURIComponent(id)}` : null;
}

const orderPath = (orderId: string) => `/v1/orders/${encodeURIComponent(orderId)}`;

/** Two decimals or none: a whole amount has none, the only way of the Colombian peso. */
const valueOf = (minor: number, currency: string) =>
  toDecimal(minor, currency).replace(/\.00$/, "");

const REFUND_STATES: Readonly<Record<string, ProcessorRefund["state"]>> = {
  processed: "given",
  refunded: "given",
  failed: "failed",
  rejected: "failed",
};

function paidBy({ currency, transactions }: Order): ProcessorPayment {
  const taken = transactions?.payments?.find(({ status }) => TAKEN.has(status));
  if (!taken) throw new ProcessorError("unavailable", "mercadopago: a paid order has no payment");
  return {
    id: taken.id,
    // Not `paid_amount`, which counts the discounts Mercado Pago gives its customer.
    amountMinor: fromDecimal(taken.amount, currency),
    currency,
    paidAt: null,
  };
}

export const mercadopago: PaymentProcessor = {
  manifest: mercadopagoManifest,

  async checkAccount({ accessToken }, currency) {
    const user = await call(accessToken, "GET", "/users/me", userAnswer);
    return {
      mode: user.tags?.includes("test_user") ? "test" : "live",
      name: user.nickname ?? null,
      pending: COUNTRIES[currency]?.site === user.site_id ? null : "no_payment_method",
    };
  },

  async createCheckout({ accessToken }, input) {
    const slow = await slowTypes(accessToken, input.currency);
    const amount = valueOf(input.amountMinor, input.currency);
    const minutes = Math.max(1, Math.ceil((input.expiresAt.getTime() - Date.now()) / 60_000));
    const order = await call(accessToken, "POST", "/v1/orders", orderAnswer, {
      idempotencyKey: input.reference,
      json: {
        type: "online",
        processing_mode: "manual",
        external_reference: input.reference,
        total_amount: amount,
        expiration_time: `PT${minutes}M`,
        description: input.description,
        items: [{ title: input.description.slice(0, 256), quantity: 1, unit_price: amount }],
        payer: { email: input.customer.email },
        config: {
          online: {
            success_url: input.returnUrl,
            pending_url: input.returnUrl,
            failure_url: input.cancelUrl,
            // Not "all": a customer who has yet to scan the Pix code would be sent away.
            auto_return: "approved",
          },
          ...(slow.length > 0 ? { payment_method: { not_allowed_types: slow } } : {}),
        },
      },
    });
    // An order takes no currency: it is made in the account's. The page of another one is
    // given to nobody, and ends by itself.
    if (order.currency !== input.currency) {
      throw new ProcessorError("refused", `mercadopago: the account charges ${order.currency}`);
    }
    const url = pageOf(order);
    if (!url) throw new ProcessorError("unavailable", "mercadopago: an order came with no page");
    return { checkoutId: order.id, url };
  },

  async readCheckout({ accessToken }, checkoutId) {
    const order = await call(accessToken, "GET", orderPath(checkoutId), orderAnswer);
    switch (order.status) {
      case "processed":
      case "refunded":
      case "charged_back":
        return { state: "paid", payment: paidBy(order) };
      // `failed`: an order takes one attempt (`config.online.retries`), a refused card ends it.
      case "failed":
      case "canceled":
      case "expired":
        return { state: "closed" };
      case "created":
      case "action_required":
        return { state: "open", url: pageOf(order) };
      default:
        // `processing`: the customer paid, and Mercado Pago reviews it.
        return { state: "open", url: null };
    }
  },

  async closeCheckout({ accessToken }, checkoutId) {
    // A key per attempt: one the first refused must not answer for the next.
    await call(accessToken, "POST", `${orderPath(checkoutId)}/cancel`, z.unknown(), {
      idempotencyKey: crypto.randomUUID(),
    });
  },

  refunds: {
    async give({ accessToken }, { checkoutId, paymentId, amountMinor, currency, reference }) {
      await call(accessToken, "POST", `${orderPath(checkoutId)}/refund`, z.unknown(), {
        idempotencyKey: reference,
        json: { transactions: [{ id: paymentId, amount: valueOf(amountMinor, currency) }] },
      });
    },

    async list({ accessToken }, { checkoutId }) {
      const order = await call(accessToken, "GET", orderPath(checkoutId), orderAnswer);
      return (order.transactions?.refunds ?? []).map(({ id, status, amount }) => ({
        id,
        amountMinor: fromDecimal(amount, order.currency),
        state: REFUND_STATES[status] ?? "pending",
      }));
    },
  },
};

import { z } from "zod";

import {
  type PaymentProcessor,
  type ProcessorAccount,
  ProcessorError,
  type ProcessorRefund,
} from "../contract";
import { callProcessor } from "../http";
import { squareManifest } from "./square.manifest";

interface Host {
  readonly mode: ProcessorAccount["mode"];
  readonly api: string;
}
const LIVE: Host = { mode: "live", api: "https://connect.squareup.com" };
const SANDBOX: Host = { mode: "test", api: "https://connect.squareupsandbox.com" };

const API_VERSION = "2026-11-18";
const LINKS = "/v2/online-checkout/payment-links";

const locationAnswer = z.object({
  location: z.object({
    id: z.string().min(1),
    name: z.string().nullish(),
    business_name: z.string().nullish(),
    currency: z.string(),
    capabilities: z.array(z.string()).nullish(),
  }),
});
type Location = z.infer<typeof locationAnswer>["location"];
const linkAnswer = z.object({
  payment_link: z.object({ id: z.string().min(1), order_id: z.string().min(1), url: z.url() }),
});
const orderAnswer = z.object({
  order: z.object({
    state: z.string(),
    /** One for each payment of the order, under the payment's own id. */
    tenders: z.array(z.object({ id: z.string().min(1) })).nullish(),
  }),
});
const paymentAnswer = z.object({
  payment: z.object({
    id: z.string().min(1),
    status: z.string(),
    total_money: z.object({ amount: z.int(), currency: z.string() }),
    created_at: z.string().nullish(),
    refund_ids: z.array(z.string()).nullish(),
  }),
});
const refundAnswer = z.object({
  refund: z.object({
    id: z.string().min(1),
    status: z.string(),
    amount_money: z.object({ amount: z.int() }),
  }),
});

const call = <Answer>(
  { api }: Host,
  accessToken: string | undefined,
  method: "GET" | "POST" | "DELETE",
  path: string,
  answer: z.ZodType<Answer>,
  json?: unknown,
) =>
  callProcessor(
    {
      processor: "square",
      method,
      url: `${api}${path}`,
      authorization: `Bearer ${accessToken ?? ""}`,
      headers: { "Square-Version": API_VERSION },
      ...(json === undefined ? {} : { body: { json } }),
    },
    answer,
  );

/**
 * Asks the host the token belongs to. Nothing in a token says it, and each host refuses the
 * other's: the sandbox is only asked once the live one refused.
 */
async function onItsHost<Answer>(
  ask: (host: Host) => Promise<Answer>,
): Promise<{ host: Host; answer: Answer }> {
  try {
    return { host: LIVE, answer: await ask(LIVE) };
  } catch (error) {
    if (!(error instanceof ProcessorError) || error.kind !== "unauthorized") throw error;
  }
  return { host: SANDBOX, answer: await ask(SANDBOX) };
}

/** The main location: the one Square made with the account. */
const mainLocation = (accessToken: string | undefined) =>
  onItsHost((host) => call(host, accessToken, "GET", "/v2/locations/main", locationAnswer));

/** Why a location cannot charge a currency: it only charges its own. */
function pendingOf(location: Location, currency: string): ProcessorAccount["pending"] {
  if (!location.capabilities?.includes("CREDIT_CARD_PROCESSING")) return "account_not_verified";
  return location.currency === currency.toUpperCase() ? null : "no_payment_method";
}

/**
 * A checkout is a payment link and its order: only the link closes, and only the order,
 * which outlives it, says what was paid.
 */
const checkoutIdOf = (linkId: string, orderId: string) => `${linkId}.${orderId}`;
const idsOf = (checkoutId: string) => {
  const [linkId = "", orderId = ""] = checkoutId.split(".");
  return { linkId: encodeURIComponent(linkId), orderId: encodeURIComponent(orderId) };
};

const paymentPath = (paymentId: string) => `/v2/payments/${encodeURIComponent(paymentId)}`;

const REFUND_STATES: Readonly<Record<string, ProcessorRefund["state"]>> = {
  COMPLETED: "given",
  REJECTED: "failed",
  FAILED: "failed",
};

export const square: PaymentProcessor = {
  manifest: squareManifest,

  async checkAccount({ accessToken }, currency) {
    const { host, answer } = await mainLocation(accessToken);
    const { location } = answer;
    return {
      mode: host.mode,
      name: location.business_name ?? location.name ?? null,
      pending: pendingOf(location, currency),
    };
  },

  async createCheckout({ accessToken }, input) {
    const { host, answer } = await mainLocation(accessToken);
    const { location } = answer;
    const pending = pendingOf(location, input.currency);
    if (pending) {
      throw new ProcessorError("refused", `square: ${pending} for ${input.currency}`);
    }
    const { payment_link: link } = await call(host, accessToken, "POST", LINKS, linkAnswer, {
      idempotency_key: input.reference,
      order: {
        location_id: location.id,
        reference_id: input.reference,
        line_items: [
          {
            name: input.description.slice(0, 512),
            quantity: "1",
            base_price_money: { amount: input.amountMinor, currency: input.currency },
          },
        ],
        pricing_options: { auto_apply_discounts: false, auto_apply_taxes: false },
      },
      // Nothing on the page may change the amount, nor pay it days later.
      checkout_options: {
        redirect_url: input.returnUrl,
        allow_tipping: false,
        enable_coupon: false,
        enable_loyalty: false,
        phone_collection: "HIDDEN",
        accepted_payment_methods: { afterpay_clearpay: false, bank_account: false },
      },
      pre_populated_data: { buyer_email: input.customer.email },
    });
    return { checkoutId: checkoutIdOf(link.id, link.order_id), url: link.url };
  },

  async readCheckout({ accessToken }, checkoutId) {
    const { linkId, orderId } = idsOf(checkoutId);
    const { host, answer } = await onItsHost((itsHost) =>
      call(itsHost, accessToken, "GET", `/v2/orders/${orderId}`, orderAnswer),
    );
    const { state, tenders } = answer.order;
    const payments = await Promise.all(
      (tenders ?? []).map(async ({ id }) => {
        return (await call(host, accessToken, "GET", paymentPath(id), paymentAnswer)).payment;
      }),
    );
    const kept = payments.filter(({ status }) => status !== "FAILED" && status !== "CANCELED");
    if (kept.some(({ status }) => status !== "COMPLETED")) return { state: "open", url: null };
    // An order may hold several, such as a gift card and a card for the rest.
    const [first] = kept;
    if (first) {
      return {
        state: "paid",
        payment: {
          id: first.id,
          amountMinor: kept.reduce((sum, { total_money }) => sum + total_money.amount, 0),
          currency: first.total_money.currency.toUpperCase(),
          paidAt: first.created_at ? new Date(first.created_at) : null,
        },
      };
    }
    if (state === "CANCELED") return { state: "closed" };
    const { payment_link: link } = await call(
      host,
      accessToken,
      "GET",
      `${LINKS}/${linkId}`,
      linkAnswer,
    );
    return { state: "open", url: link.url };
  },

  async closeCheckout({ accessToken }, checkoutId) {
    // Square cancels the order with its link.
    const path = `${LINKS}/${idsOf(checkoutId).linkId}`;
    await onItsHost((host) => call(host, accessToken, "DELETE", path, z.unknown()));
  },

  refunds: {
    async give({ accessToken }, { paymentId, amountMinor, currency, reference }) {
      // The location only tells the token's host: a refund is never tried on both.
      const { host } = await mainLocation(accessToken);
      await call(host, accessToken, "POST", "/v2/refunds", z.unknown(), {
        idempotency_key: reference,
        payment_id: paymentId,
        amount_money: { amount: amountMinor, currency },
      });
    },

    async list({ accessToken }, { paymentId }) {
      const { host, answer } = await onItsHost((itsHost) =>
        call(itsHost, accessToken, "GET", paymentPath(paymentId), paymentAnswer),
      );
      return Promise.all(
        (answer.payment.refund_ids ?? []).map(async (id) => {
          const path = `/v2/refunds/${encodeURIComponent(id)}`;
          const { refund } = await call(host, accessToken, "GET", path, refundAnswer);
          return {
            id: refund.id,
            amountMinor: refund.amount_money.amount,
            state: REFUND_STATES[refund.status] ?? "pending",
          };
        }),
      );
    },
  },
};

import { z } from "zod";

import { fromDecimal, toDecimal } from "../amounts";
import { type CheckoutState, type PaymentProcessor, ProcessorError } from "../contract";
import { callProcessor } from "../http";
import { xenditManifest } from "./xendit.manifest";

const API = "https://api.xendit.co";
/** The version its payment requests ask for. Its sessions have none. */
const PAYMENTS_VERSION = "2024-11-11";

/** Xendit refuses a page that closes less than 10 minutes from its own clock. */
const SHORTEST_LIFE_MS = 11 * 60 * 1000;

/** A page is made for one country, which its currency names. */
const COUNTRIES: Readonly<Record<string, string>> = {
  IDR: "ID",
  MYR: "MY",
  PHP: "PH",
  SGD: "SG",
  THB: "TH",
  VND: "VN",
};

/** The languages of Xendit's page among those of Louez. It opens in English in any other. */
const LOCALES: ReadonlySet<string> = new Set(["en", "es", "id"]);

const session = z.object({
  payment_session_id: z.string().min(1),
  status: z.string(),
  amount: z.number(),
  currency: z.string(),
  payment_link_url: z.url().nullish(),
  payment_id: z.string().nullish(),
  latest_payment_request_id: z.string().nullish(),
});
const paymentRequest = z.object({
  status: z.string(),
  request_amount: z.number(),
  currency: z.string(),
  latest_payment_id: z.string().nullish(),
});

const call = <Answer>(
  secretKey: string | undefined,
  method: "GET" | "POST",
  path: string,
  answer: z.ZodType<Answer>,
  json?: unknown,
) =>
  callProcessor(
    {
      processor: "xendit",
      method,
      url: `${API}${path}`,
      authorization: `Basic ${Buffer.from(`${secretKey ?? ""}:`).toString("base64")}`,
      ...(path.startsWith("/v3/") ? { headers: { "api-version": PAYMENTS_VERSION } } : {}),
      ...(json === undefined ? {} : { body: { json } }),
    },
    answer,
  );

const sessionPath = (checkoutId: string) => `/sessions/${encodeURIComponent(checkoutId)}`;
const requestPath = (requestId: string) => `/v3/payment_requests/${encodeURIComponent(requestId)}`;

function paid(id: string | null | undefined, amount: number, currency: string): CheckoutState {
  if (!id) throw new ProcessorError("unavailable", "xendit: a paid page names no payment");
  return {
    state: "paid",
    payment: {
      id,
      amountMinor: fromDecimal(amount, currency),
      currency: currency.toUpperCase(),
      paidAt: null,
    },
  };
}

/**
 * What became of the last payment started on a page that is over. Xendit still takes the
 * money of one the customer began before (a QR code, a wallet's screen), and then leaves
 * the page's own status as it is: only the payment says it.
 */
async function readLastPayment(
  secretKey: string | undefined,
  requestId: string,
): Promise<CheckoutState> {
  const request = await call(secretKey, "GET", requestPath(requestId), paymentRequest);
  switch (request.status) {
    case "SUCCEEDED":
      return paid(request.latest_payment_id, request.request_amount, request.currency);
    case "CANCELED":
    case "EXPIRED":
    case "FAILED":
      return { state: "closed" };
    default:
      return { state: "open", url: null };
  }
}

export const xendit: PaymentProcessor = {
  manifest: xenditManifest,

  async checkAccount({ secretKey }) {
    // An empty create is refused for what it lacks by a key that may write, and for the
    // permission by one that may not: nothing is opened either way.
    try {
      await call(secretKey, "POST", "/sessions", z.unknown(), {});
    } catch (error) {
      if (!(error instanceof ProcessorError) || error.kind !== "refused") throw error;
    }
    return {
      mode: secretKey?.startsWith("xnd_development_") ? "test" : "live",
      name: null,
      pending: null,
    };
  },

  async createCheckout({ secretKey }, input) {
    const country = COUNTRIES[input.currency];
    if (!country) throw new ProcessorError("refused", `xendit: no page in ${input.currency}`);
    // No `allowed_payment_channels`: Xendit refuses a page that names a channel the account
    // has not activated, and no call says which ones it has. The page offers those the store
    // turned on, for as long as it lives.
    const opened = await call(secretKey, "POST", "/sessions", session, {
      reference_id: input.reference,
      session_type: "PAY",
      mode: "PAYMENT_LINK",
      capture_method: "AUTOMATIC",
      amount: Number(toDecimal(input.amountMinor, input.currency)),
      currency: input.currency,
      country,
      description: input.description.slice(0, 1000),
      expires_at: new Date(
        Math.max(Date.now() + SHORTEST_LIFE_MS, input.expiresAt.getTime()),
      ).toISOString(),
      ...(LOCALES.has(input.locale) ? { locale: input.locale } : {}),
      success_return_url: input.returnUrl,
      cancel_return_url: input.cancelUrl,
    });
    if (!opened.payment_link_url) {
      throw new ProcessorError("unavailable", "xendit: a session came with no page");
    }
    return { checkoutId: opened.payment_session_id, url: opened.payment_link_url };
  },

  async readCheckout({ secretKey }, checkoutId) {
    const read = await call(secretKey, "GET", sessionPath(checkoutId), session);
    switch (read.status) {
      case "COMPLETED":
        return paid(read.payment_id, read.amount, read.currency);
      case "CANCELED":
      case "EXPIRED":
        return read.latest_payment_request_id
          ? readLastPayment(secretKey, read.latest_payment_request_id)
          : { state: "closed" };
      default:
        return { state: "open", url: read.payment_link_url ?? null };
    }
  },

  async closeCheckout({ secretKey }, checkoutId) {
    const path = sessionPath(checkoutId);
    const read = await call(secretKey, "GET", path, session);
    if (read.status === "COMPLETED") return;
    const ended =
      read.status === "ACTIVE" ? await call(secretKey, "POST", `${path}/cancel`, session) : read;
    // The payment the customer began outlives its page: it is cancelled too.
    if (ended.latest_payment_request_id) {
      const request = requestPath(ended.latest_payment_request_id);
      await call(secretKey, "POST", `${request}/cancel`, z.unknown());
    }
  },
};

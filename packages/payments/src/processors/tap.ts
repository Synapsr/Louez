import { z } from "zod";

import { fromDecimal, toDecimal } from "../amounts";
import { type PaymentProcessor, ProcessorError } from "../contract";
import { callProcessor } from "../http";
import { tapManifest } from "./tap.manifest";

const API = "https://api.tap.company/v2/charges";

/** The minutes a page may live: Tap refuses less and more. */
const SHORTEST_LIFE = 5;
const LONGEST_LIFE = 60;

const chargeAnswer = z.object({
  id: z.string().min(1),
  status: z.string(),
  // What was asked, and what the store is owed. `transaction` has its own amount, in the
  // currency the customer's bank was charged in.
  amount: z.number(),
  currency: z.string(),
  transaction: z.object({ url: z.url().nullish().catch(null) }),
  activities: z.array(z.object({ status: z.string(), created: z.int().nullish() })).nullish(),
});

const call = <Answer>(
  secretKey: string | undefined,
  method: "GET" | "POST",
  path: string,
  answer: z.ZodType<Answer>,
  { json, language }: { json?: unknown; language?: "ar" | "en" } = {},
) =>
  callProcessor(
    {
      processor: "tap",
      method,
      url: `${API}${path}`,
      authorization: `Bearer ${secretKey ?? ""}`,
      ...(language ? { headers: { lang_code: language } } : {}),
      ...(json === undefined ? {} : { body: { json } }),
    },
    answer,
  );

/**
 * What the page offers: every means the store turned on at Tap. In Egypt one of them,
 * Fawry, is a code paid days later at a counter, and Tap has no list to leave it out of:
 * the page then takes cards only.
 */
const sourceFor = (currency: string) => (currency === "EGP" ? "src_card" : "src_all");

export const tap: PaymentProcessor = {
  manifest: tapManifest,

  async checkAccount({ secretKey }) {
    // Tap names no account to a key. An account with no charge yet is refused the list, by
    // another status than a wrong key.
    try {
      await call(secretKey, "POST", "/list", z.unknown(), { json: { limit: 1 } });
    } catch (error) {
      if (!(error instanceof ProcessorError) || error.kind !== "refused") throw error;
    }
    return {
      mode: secretKey?.startsWith("sk_test_") ? "test" : "live",
      name: null,
      pending: null,
    };
  },

  async createCheckout({ secretKey }, input) {
    const minutes = Math.ceil((input.expiresAt.getTime() - Date.now()) / 60_000);
    const charge = await call(secretKey, "POST", "", chargeAnswer, {
      language: input.locale === "ar" ? "ar" : "en",
      json: {
        amount: Number(toDecimal(input.amountMinor, input.currency)),
        currency: input.currency,
        customer_initiated: true,
        threeDSecure: true,
        description: input.description,
        reference: {
          transaction: input.reference,
          order: input.reference,
          idempotent: input.reference,
        },
        customer: { first_name: input.customer.name.slice(0, 100), email: input.customer.email },
        source: { id: sourceFor(input.currency) },
        // Tap adds its own `tap_id` to the address, and has no other one for a customer who
        // gives up.
        redirect: { url: input.returnUrl },
        transaction: {
          expiry: {
            period: Math.min(LONGEST_LIFE, Math.max(SHORTEST_LIFE, minutes)),
            type: "MINUTE",
          },
        },
      },
    });
    const { url } = charge.transaction;
    if (!url) throw new ProcessorError("unavailable", "tap: a charge came with no page");
    return { checkoutId: charge.id, url };
  },

  async readCheckout({ secretKey }, checkoutId) {
    const charge = await call(secretKey, "GET", `/${encodeURIComponent(checkoutId)}`, chargeAnswer);
    switch (charge.status) {
      case "CAPTURED": {
        const captured = charge.activities?.find(({ status }) => status === "CAPTURED");
        return {
          state: "paid",
          payment: {
            id: charge.id,
            amountMinor: fromDecimal(charge.amount, charge.currency),
            currency: charge.currency.toUpperCase(),
            paidAt: captured?.created ? new Date(captured.created) : null,
          },
        };
      }
      // A charge takes one attempt: a refused one ends the page, like its expiry (ABANDONED).
      case "ABANDONED":
      case "CANCELLED":
      case "DECLINED":
      case "FAILED":
      case "RESTRICTED":
      case "TIMEDOUT":
      case "VOID":
        return { state: "closed" };
      // The page is over, and Tap does not know whether the bank took the money.
      case "UNKNOWN":
        return { state: "open", url: null };
      default:
        return { state: "open", url: charge.transaction.url ?? null };
    }
  },

  async closeCheckout() {
    throw new ProcessorError("refused", "tap: a page only ends by its own expiry");
  },
};

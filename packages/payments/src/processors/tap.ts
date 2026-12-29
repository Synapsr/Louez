import { z } from "zod";

import { fromDecimal, toDecimal } from "../amounts";
import { type PaymentProcessor, ProcessorError } from "../contract";
import { callProcessor } from "../http";
import { tapManifest } from "./tap.manifest";

const API = "https://api.tap.company/v2";
const CHARGES = "/charges";
/** Blocks an amount on a credit card: the same page and the same answer as a charge. */
const HOLDS = "/authorize";
const isHold = (id: string) => id.startsWith("auth_");
const pathOf = (id: string) => `${isHold(id) ? HOLDS : CHARGES}/${encodeURIComponent(id)}`;

/** How long Tap may keep a hold taken on its page, before it releases it by itself. */
const HOLD_HOURS = 168;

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
  customer: z.object({ id: z.string().nullish() }).nullish(),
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

/** Every way a payment, or a hold, ends with nothing taken. */
const OVER: ReadonlySet<string> = new Set([
  "ABANDONED",
  "CANCELLED",
  "DECLINED",
  "FAILED",
  "RESTRICTED",
  "TIMEDOUT",
  "VOID",
]);

export const tap: PaymentProcessor = {
  manifest: tapManifest,

  async checkAccount({ secretKey }) {
    // Tap names no account to a key. An account with no charge yet is refused the list, by
    // another status than a wrong key.
    try {
      await call(secretKey, "POST", `${CHARGES}/list`, z.unknown(), { json: { limit: 1 } });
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
    const charge = await call(secretKey, "POST", input.hold ? HOLDS : CHARGES, chargeAnswer, {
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
        ...(input.hold
          ? { source: { id: "src_card" }, auto: { type: "VOID", time: HOLD_HOURS } }
          : { source: { id: sourceFor(input.currency) } }),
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
    const charge = await call(secretKey, "GET", pathOf(checkoutId), chargeAnswer);
    // A charge takes one attempt: a refused one ends the page, like its expiry (ABANDONED).
    if (OVER.has(charge.status)) return { state: "closed" };
    const since = charge.activities?.find(({ status }) => status === charge.status)?.created;
    const taken = {
      id: charge.id,
      amountMinor: fromDecimal(charge.amount, charge.currency),
      currency: charge.currency.toUpperCase(),
    };
    switch (charge.status) {
      case "CAPTURED":
        return { state: "paid", payment: { ...taken, paidAt: since ? new Date(since) : null } };
      case "AUTHORIZED":
        return {
          state: "held",
          hold: {
            ...taken,
            expiresAt: new Date((since ?? Date.now()) + HOLD_HOURS * 3_600_000),
          },
        };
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

  holds: {
    async read({ secretKey }, { holdId }) {
      const { status } = await call(secretKey, "GET", pathOf(holdId), chargeAnswer);
      // The charge that took it has its own id, which the hold does not name.
      if (status === "CAPTURED") return { state: "captured", amountMinor: null };
      return { state: OVER.has(status) ? "released" : "held" };
    },

    async capture({ secretKey }, { holdId, currency }, amountMinor) {
      const { customer } = await call(secretKey, "GET", pathOf(holdId), chargeAnswer);
      const charge = await call(secretKey, "POST", CHARGES, chargeAnswer, {
        json: {
          amount: Number(toDecimal(amountMinor, currency)),
          currency,
          customer_initiated: true,
          threeDSecure: true,
          customer: { id: customer?.id },
          source: { id: holdId },
          reference: { idempotent: holdId },
        },
      });
      if (OVER.has(charge.status)) {
        throw new ProcessorError("refused", `tap: a capture is ${charge.status}`);
      }
    },

    async release({ secretKey }, { holdId }) {
      await call(secretKey, "POST", `${pathOf(holdId)}/void`, z.unknown());
    },
  },
};

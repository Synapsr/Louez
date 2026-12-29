import { z } from "zod";

import { fromDecimal, toDecimal } from "../amounts";
import { type PaymentProcessor, ProcessorError } from "../contract";
import { callProcessor } from "../http";
import { chargilyManifest } from "./chargily.manifest";

const LIVE_API = "https://pay.chargily.net/api/v2";
const TEST_API = "https://pay.chargily.net/test/api/v2";

const checkoutAnswer = z.object({
  id: z.string().min(1),
  status: z.string(),
  /** Whole dinars. */
  amount: z.int(),
  currency: z.string(),
  checkout_url: z.url(),
});
const balanceAnswer = z.object({ wallets: z.array(z.unknown()) });

const isTestKey = (secretKey: string | undefined) => secretKey?.startsWith("test_") ?? false;

const call = <Answer>(
  secretKey: string | undefined,
  method: "GET" | "POST",
  path: string,
  answer: z.ZodType<Answer>,
  json?: unknown,
) =>
  callProcessor(
    {
      processor: "chargily",
      method,
      url: `${isTestKey(secretKey) ? TEST_API : LIVE_API}${path}`,
      authorization: `Bearer ${secretKey ?? ""}`,
      ...(json === undefined ? {} : { body: { json } }),
    },
    answer,
  );

const readBalance = (secretKey: string | undefined) =>
  call(secretKey, "GET", "/balance", balanceAnswer);

/**
 * Chargily answers 403 to what a good key may not do, such as closing a page that is no
 * longer pending: a key that still reads its balance is not the problem.
 */
async function tellKeyApart<T>(secretKey: string | undefined, asked: () => Promise<T>): Promise<T> {
  try {
    return await asked();
  } catch (error) {
    if (!(error instanceof ProcessorError) || error.kind !== "unauthorized") throw error;
    await readBalance(secretKey);
    throw new ProcessorError("refused", "chargily: refused to a key that reads its balance");
  }
}

export const chargily: PaymentProcessor = {
  manifest: chargilyManifest,

  async checkAccount({ secretKey }) {
    // Chargily names no account to a key.
    await readBalance(secretKey);
    return { mode: isTestKey(secretKey) ? "test" : "live", name: null, pending: null };
  },

  async createCheckout({ secretKey }, input) {
    const amount = Number(toDecimal(input.amountMinor, input.currency));
    if (!Number.isInteger(amount)) {
      throw new ProcessorError("refused", "chargily: takes whole dinars only");
    }
    // The page ends 30 minutes after it opens, a time Chargily does not let one choose.
    const checkout = await tellKeyApart(secretKey, () =>
      call(secretKey, "POST", "/checkouts", checkoutAnswer, {
        amount,
        currency: input.currency.toLowerCase(),
        description: input.description,
        success_url: input.returnUrl,
        failure_url: input.cancelUrl,
        locale: input.locale === "ar" || input.locale === "fr" ? input.locale : "en",
        // By default the customer pays Chargily's fees on top of the amount.
        chargily_pay_fees_allocation: "merchant",
        metadata: { louezPaymentId: input.reference },
      }),
    );
    return { checkoutId: checkout.id, url: checkout.checkout_url };
  },

  async readCheckout({ secretKey }, checkoutId) {
    const checkout = await call(
      secretKey,
      "GET",
      `/checkouts/${encodeURIComponent(checkoutId)}`,
      checkoutAnswer,
    );
    switch (checkout.status) {
      case "paid":
        return {
          state: "paid",
          payment: {
            id: checkout.id,
            amountMinor: fromDecimal(checkout.amount, checkout.currency),
            currency: checkout.currency.toUpperCase(),
            paidAt: null,
          },
        };
      // One checkout is one payment: another try is another checkout.
      case "canceled":
      case "expired":
      case "failed":
        return { state: "closed" };
      default:
        return { state: "open", url: checkout.checkout_url };
    }
  },

  async closeCheckout({ secretKey }, checkoutId) {
    await tellKeyApart(secretKey, () =>
      call(secretKey, "POST", `/checkouts/${encodeURIComponent(checkoutId)}/expire`, z.unknown()),
    );
  },
};

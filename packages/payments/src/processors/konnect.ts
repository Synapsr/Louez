import { z } from "zod";

import { type PaymentProcessor, ProcessorError } from "../contract";
import { callProcessor } from "../http";
import { konnectManifest } from "./konnect.manifest";

interface Host {
  readonly mode: "live" | "test";
  readonly api: string;
  /** Where customers pay. */
  readonly gateway: string;
}

const LIVE: Host = {
  mode: "live",
  api: "https://api.konnect.network/api/v2",
  gateway: "https://gateway.konnect.network",
};
const TEST: Host = {
  mode: "test",
  api: "https://api.sandbox.konnect.network/api/v2",
  gateway: "https://gateway.sandbox.konnect.network",
};

const OPENING = "/payments/init-payment";

/**
 * How long past its end a page still counts as open: the card is typed on the bank's page,
 * and a customer already there may finish after Konnect's clock runs out.
 */
const GRACE_MS = 15 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const openedAnswer = z.object({ payUrl: z.url(), paymentRef: z.string().min(1) });
const paymentAnswer = z.object({
  payment: z.object({
    id: z.string().min(1),
    status: z.string(),
    amount: z.int(),
    token: z.string(),
    expirationDate: z.string().nullish(),
    link: z.url().nullish(),
  }),
});
const walletAnswer = z.object({ name: z.string().nullish(), status: z.string().nullish() });

const call = <Answer>(
  host: Host,
  apiKey: string | undefined,
  method: "GET" | "POST",
  path: string,
  answer: z.ZodType<Answer>,
  json?: unknown,
) =>
  callProcessor(
    {
      processor: "konnect",
      method,
      url: `${host.api}${path}`,
      // Konnect reads its key in a header of its own.
      authorization: "",
      headers: { "x-api-key": apiKey ?? "" },
      ...(json === undefined ? {} : { body: { json } }),
    },
    answer,
  );

/**
 * Whether a host knows the key, which does not say its own. An empty request opens nothing:
 * a wrong key is refused before Konnect looks at what is missing.
 */
async function knowsKey(host: Host, apiKey: string | undefined): Promise<boolean> {
  try {
    await call(host, apiKey, "POST", OPENING, z.unknown(), {});
    return true;
  } catch (error) {
    if (!(error instanceof ProcessorError) || error.kind === "unavailable") throw error;
    return error.kind === "refused";
  }
}

const unknownKey = () => new ProcessorError("unauthorized", "konnect: no host knows the key");

/** A payment and its host. Neither says it: the live one is asked first. */
async function readPayment(apiKey: string | undefined, checkoutId: string) {
  const path = `/payments/${encodeURIComponent(checkoutId)}`;
  try {
    return { host: LIVE, ...(await call(LIVE, apiKey, "GET", path, paymentAnswer)) };
  } catch (error) {
    if (!(error instanceof ProcessorError) || error.kind === "unavailable") throw error;
    return { host: TEST, ...(await call(TEST, apiKey, "GET", path, paymentAnswer)) };
  }
}

/**
 * Konnect keeps the status of an unpaid page as it was, and gives the date it ends. The
 * documentation shows a bare day, which lasts until its end.
 */
function isOver(expirationDate: string | null | undefined): boolean {
  if (!expirationDate) return false;
  const end = Date.parse(expirationDate) + (expirationDate.includes("T") ? 0 : DAY_MS);
  return Date.now() > end + GRACE_MS;
}

export const konnect: PaymentProcessor = {
  manifest: konnectManifest,

  async checkAccount({ apiKey, walletId }) {
    const host = (await knowsKey(LIVE, apiKey))
      ? LIVE
      : (await knowsKey(TEST, apiKey))
        ? TEST
        : null;
    if (!host) throw unknownKey();
    // What Konnect's own payment page reads of the wallet it pays into.
    const wallet = await call(
      host,
      apiKey,
      "GET",
      `/wallets/${encodeURIComponent(walletId ?? "")}/public`,
      walletAnswer,
    );
    return {
      mode: host.mode,
      name: wallet.name ?? null,
      pending:
        host === LIVE && wallet.status && wallet.status !== "verified"
          ? "account_not_verified"
          : null,
    };
  },

  async createCheckout({ apiKey, walletId }, input) {
    const minutes = Math.ceil((input.expiresAt.getTime() - Date.now()) / 60_000);
    const json = {
      receiverWalletId: walletId,
      token: input.currency,
      // Thousandths of a dinar, cents of the others: the minor units of Louez.
      amount: input.amountMinor,
      type: "immediate",
      description: input.description,
      // Never a bank transfer, which Konnect also takes and which takes days.
      acceptedPaymentMethods: ["bank_card", "e-DINAR", "wallet"],
      lifespan: Math.max(1, minutes),
      checkoutForm: false,
      addPaymentFeesToAmount: false,
      firstName: input.customer.name,
      email: input.customer.email,
      orderId: input.reference,
      // Without a `webhook`, which would take the customer there instead. A failed payment
      // can be tried again, so it goes back to where the customer resumes theirs.
      successUrl: input.returnUrl,
      failUrl: input.cancelUrl,
    };
    for (const host of [LIVE, TEST]) {
      try {
        const opened = await call(host, apiKey, "POST", OPENING, openedAnswer, json);
        return { checkoutId: opened.paymentRef, url: opened.payUrl };
      } catch (error) {
        if (!(error instanceof ProcessorError) || error.kind !== "unauthorized") throw error;
        // An account over its limits is answered like a wrong key.
        if (await knowsKey(host, apiKey)) {
          throw new ProcessorError("refused", "konnect: the account may not open a payment");
        }
      }
    }
    throw unknownKey();
  },

  async readCheckout({ apiKey }, checkoutId) {
    const { host, payment } = await readPayment(apiKey, checkoutId);
    if (payment.status === "completed") {
      return {
        state: "paid",
        payment: {
          id: payment.id,
          amountMinor: payment.amount,
          currency: payment.token.toUpperCase(),
          paidAt: null,
        },
      };
    }
    // A failed attempt leaves the page as it was, for the customer to try again.
    if (isOver(payment.expirationDate)) return { state: "closed" };
    const page = `${host.gateway}/pay?${new URLSearchParams({ payment_ref: payment.id })}`;
    return { state: "open", url: payment.link ?? page };
  },

  async closeCheckout() {
    throw new ProcessorError("refused", "konnect: a page only ends by its own expiry");
  },
};

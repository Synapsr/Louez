import { z } from "zod";

import { fromDecimal, toDecimal } from "../amounts";
import { type HoldState, type PaymentProcessor, ProcessorError } from "../contract";
import { callProcessor } from "../http";
import { mollieManifest } from "./mollie.manifest";

const API = "https://api.mollie.com/v2";

/**
 * The methods that answer while the customer is there. Mollie also has slow ones (a bank
 * transfer may take twelve days, a Multibanco reference three) and pay-later ones, which
 * ask for each line and a shipment: a booking that holds stock cannot wait for them.
 */
const INSTANT_METHODS: ReadonlySet<string> = new Set([
  "applepay",
  "bancomatpay",
  "bancontact",
  "belfius",
  "bizum",
  "blik",
  "creditcard",
  "eps",
  "ideal",
  "kbc",
  "mbway",
  "mobilepay",
  "mybank",
  "paybybank",
  "paypal",
  "przelewy24",
  "satispay",
  "swish",
  "trustly",
  "twint",
  "vipps",
  "wero",
]);

/** The one instant method Mollie blocks an amount on. */
const HOLD_METHOD = "creditcard";
/** How long Mollie keeps a card's hold at the least, for one whose date it does not say. */
const HOLD_DAYS = 7;

/** The languages of Mollie's page. Any other lets it follow the browser. */
const LOCALES: Readonly<Record<string, string>> = {
  da: "da_DK",
  de: "de_DE",
  en: "en_GB",
  es: "es_ES",
  fr: "fr_FR",
  it: "it_IT",
  nl: "nl_NL",
  no: "nb_NO",
  pl: "pl_PL",
  pt: "pt_PT",
  sv: "sv_SE",
};

const amount = z.object({ currency: z.string(), value: z.string() });
const link = z.object({ href: z.url() });
const paymentAnswer = z.object({
  id: z.string().min(1),
  status: z.string(),
  amount,
  paidAt: z.string().nullish(),
  captureBefore: z.string().nullish(),
  _links: z.object({ checkout: link.nullish() }),
  _embedded: z
    .object({ captures: z.array(z.object({ status: z.string(), amount: amount.nullish() })) })
    .partial()
    .nullish(),
});
const profileAnswer = z.object({ name: z.string().nullish(), status: z.string().nullish() });
const methodsAnswer = z.object({
  _embedded: z.object({ methods: z.array(z.object({ id: z.string() })) }),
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
      processor: "mollie",
      method,
      url: `${API}${path}`,
      authorization: `Bearer ${apiKey ?? ""}`,
      ...(json === undefined ? {} : { body: { json } }),
    },
    answer,
  );

/** The instant methods the store turned on at Mollie that take this currency. */
async function instantMethods(
  apiKey: string | undefined,
  currency: string,
  minor: number,
): Promise<string[]> {
  const query = new URLSearchParams({
    "amount[currency]": currency,
    "amount[value]": toDecimal(minor, currency),
  });
  const { _embedded } = await call(apiKey, "GET", `/methods?${query}`, methodsAnswer);
  return _embedded.methods.map(({ id }) => id).filter((id) => INSTANT_METHODS.has(id));
}

const paymentPath = (id: string) => `/payments/${encodeURIComponent(id)}`;

/** What a held payment became: a capture asked and not refused has taken its amount. */
function holdOf({ status, _embedded }: z.infer<typeof paymentAnswer>): HoldState {
  const taken = (_embedded?.captures ?? []).flatMap((capture) =>
    capture.status !== "failed" && capture.amount ? [capture.amount] : [],
  );
  if (taken.length > 0) {
    const amountMinor = taken.reduce(
      (sum, part) => sum + fromDecimal(part.value, part.currency),
      0,
    );
    return { state: "captured", amountMinor };
  }
  if (status === "paid") return { state: "captured", amountMinor: null };
  return { state: status === "canceled" || status === "expired" ? "released" : "held" };
}

export const mollie: PaymentProcessor = {
  manifest: mollieManifest,

  async checkAccount({ apiKey }, currency) {
    const [profile, methods] = await Promise.all([
      call(apiKey, "GET", "/profiles/me", profileAnswer),
      instantMethods(apiKey, currency, fromDecimal(100, currency)),
    ]);
    // The profile's own `mode` tells how it was made, the same for its live and test keys.
    const mode = apiKey?.startsWith("test_") ? "test" : "live";
    return {
      mode,
      name: profile.name ?? null,
      pending:
        mode === "live" && profile.status && profile.status !== "verified"
          ? "account_not_verified"
          : methods.length === 0
            ? "no_payment_method"
            : null,
    };
  },

  async createCheckout({ apiKey }, input) {
    const instant = await instantMethods(apiKey, input.currency, input.amountMinor);
    const method = input.hold ? instant.filter((id) => id === HOLD_METHOD) : instant;
    if (method.length === 0) {
      throw new ProcessorError("refused", `mollie: no instant method for ${input.currency}`);
    }
    const locale = LOCALES[input.locale];
    const payment = await call(apiKey, "POST", "/payments", paymentAnswer, {
      amount: { currency: input.currency, value: toDecimal(input.amountMinor, input.currency) },
      description: input.description.slice(0, 255),
      redirectUrl: input.returnUrl,
      cancelUrl: input.cancelUrl,
      ...(input.webhookUrl ? { webhookUrl: input.webhookUrl } : {}),
      ...(locale ? { locale } : {}),
      method,
      ...(input.hold ? { captureMode: "manual" } : {}),
      metadata: { louezPaymentId: input.reference },
    });
    const url = payment._links.checkout?.href;
    if (!url) throw new ProcessorError("unavailable", "mollie: a payment came with no page");
    return { checkoutId: payment.id, url };
  },

  async readCheckout({ apiKey }, checkoutId) {
    const payment = await call(apiKey, "GET", paymentPath(checkoutId), paymentAnswer);
    switch (payment.status) {
      case "authorized":
        return {
          state: "held",
          hold: {
            id: payment.id,
            amountMinor: fromDecimal(payment.amount.value, payment.amount.currency),
            currency: payment.amount.currency.toUpperCase(),
            expiresAt: payment.captureBefore
              ? new Date(payment.captureBefore)
              : new Date(Date.now() + HOLD_DAYS * 86_400_000),
          },
        };
      case "paid":
        return {
          state: "paid",
          payment: {
            id: payment.id,
            amountMinor: fromDecimal(payment.amount.value, payment.amount.currency),
            currency: payment.amount.currency.toUpperCase(),
            paidAt: payment.paidAt ? new Date(payment.paidAt) : null,
          },
        };
      case "canceled":
      case "expired":
      case "failed":
        return { state: "closed" };
      default:
        return { state: "open", url: payment._links.checkout?.href ?? null };
    }
  },

  async closeCheckout({ apiKey }, checkoutId) {
    await call(apiKey, "DELETE", paymentPath(checkoutId), z.unknown());
  },

  holds: {
    async read({ apiKey }, { holdId }) {
      return holdOf(
        await call(apiKey, "GET", `${paymentPath(holdId)}?embed=captures`, paymentAnswer),
      );
    },

    async capture({ apiKey }, { holdId, currency }, amountMinor) {
      await call(apiKey, "POST", `${paymentPath(holdId)}/captures`, z.unknown(), {
        amount: { currency, value: toDecimal(amountMinor, currency) },
      });
    },

    async release({ apiKey }, { holdId }) {
      await call(apiKey, "POST", `${paymentPath(holdId)}/release-authorization`, z.unknown());
    },
  },
};

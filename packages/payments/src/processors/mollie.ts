import { currencyMinorFactor } from "@louez/utils";
import { z } from "zod";

import { type PaymentProcessor, ProcessorError } from "../contract";
import { callProcessor } from "../http";
import { PROCESSOR_MANIFESTS } from "../manifests";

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
  _links: z.object({ checkout: link.nullish() }),
});
const profileAnswer = z.object({
  name: z.string().nullish(),
  mode: z.enum(["live", "test"]),
  status: z.string().nullish(),
});
const methodsAnswer = z.object({
  _embedded: z.object({ methods: z.array(z.object({ id: z.string() })) }),
});

/** Mollie writes an amount in the currency's own decimals: `10.00` EUR, `1000` JPY. */
const toValue = (minor: number, currency: string): string => {
  const factor = currencyMinorFactor(currency);
  return (minor / factor).toFixed(factor === 1 ? 0 : 2);
};

const toMinor = (value: string, currency: string): number =>
  Math.round(Number(value) * currencyMinorFactor(currency));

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
    "amount[value]": toValue(minor, currency),
  });
  const { _embedded } = await call(apiKey, "GET", `/methods?${query}`, methodsAnswer);
  return _embedded.methods.map(({ id }) => id).filter((id) => INSTANT_METHODS.has(id));
}

export const mollie: PaymentProcessor = {
  manifest: PROCESSOR_MANIFESTS.mollie,

  async checkAccount({ apiKey }, currency) {
    const [profile, methods] = await Promise.all([
      call(apiKey, "GET", "/profiles/me", profileAnswer),
      instantMethods(apiKey, currency, 100 * currencyMinorFactor(currency)),
    ]);
    return {
      mode: profile.mode,
      name: profile.name ?? null,
      pending:
        profile.mode === "live" && profile.status && profile.status !== "verified"
          ? "account_not_verified"
          : methods.length === 0
            ? "no_payment_method"
            : null,
    };
  },

  async createCheckout({ apiKey }, input) {
    const method = await instantMethods(apiKey, input.currency, input.amountMinor);
    if (method.length === 0) {
      throw new ProcessorError("refused", `mollie: no instant method for ${input.currency}`);
    }
    const locale = LOCALES[input.locale];
    const payment = await call(apiKey, "POST", "/payments", paymentAnswer, {
      amount: { currency: input.currency, value: toValue(input.amountMinor, input.currency) },
      description: input.description.slice(0, 255),
      redirectUrl: input.returnUrl,
      cancelUrl: input.cancelUrl,
      ...(input.webhookUrl ? { webhookUrl: input.webhookUrl } : {}),
      ...(locale ? { locale } : {}),
      method,
      metadata: { louezPaymentId: input.reference },
    });
    const url = payment._links.checkout?.href;
    if (!url) throw new ProcessorError("unavailable", "mollie: a payment came with no page");
    return { checkoutId: payment.id, url };
  },

  async readCheckout({ apiKey }, checkoutId) {
    const payment = await call(
      apiKey,
      "GET",
      `/payments/${encodeURIComponent(checkoutId)}`,
      paymentAnswer,
    );
    switch (payment.status) {
      case "paid":
        return {
          state: "paid",
          payment: {
            id: payment.id,
            amountMinor: toMinor(payment.amount.value, payment.amount.currency),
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
    await call(apiKey, "DELETE", `/payments/${encodeURIComponent(checkoutId)}`, z.unknown());
  },
};

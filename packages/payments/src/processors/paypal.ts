import { z } from "zod";

import { fromDecimal, toDecimal } from "../amounts";
import {
  type PaymentProcessor,
  type ProcessorAccount,
  type ProcessorCredentials,
  ProcessorError,
} from "../contract";
import { callProcessor } from "../http";
import { paypalManifest } from "./paypal.manifest";

interface Host {
  readonly mode: ProcessorAccount["mode"];
  readonly api: string;
}
const LIVE: Host = { mode: "live", api: "https://api-m.paypal.com" };
const SANDBOX: Host = { mode: "test", api: "https://api-m.sandbox.paypal.com" };

/** The languages of PayPal's page. Any other lets it follow the customer's account. */
const LOCALES: Readonly<Record<string, string>> = {
  de: "de-DE",
  en: "en-GB",
  es: "es-ES",
  fr: "fr-FR",
  id: "id-ID",
  it: "it-IT",
  ja: "ja-JP",
  ko: "ko-KR",
  nl: "nl-NL",
  pl: "pl-PL",
  pt: "pt-PT",
  ru: "ru-RU",
  zh: "zh-CN",
};

const money = z.object({ currency_code: z.string(), value: z.string() });
const orderAnswer = z.object({
  id: z.string().min(1),
  status: z.string(),
  intent: z.string().nullish(),
  links: z.array(z.object({ rel: z.string(), href: z.url() })).nullish(),
  purchase_units: z
    .array(
      z.object({
        payments: z
          .object({
            captures: z
              .array(
                z.object({
                  id: z.string().min(1),
                  status: z.string(),
                  amount: money,
                  create_time: z.string().nullish(),
                }),
              )
              .nullish(),
            authorizations: z
              .array(
                z.object({
                  id: z.string().min(1),
                  status: z.string(),
                  amount: money,
                  expiration_time: z.string().nullish(),
                }),
              )
              .nullish(),
          })
          .nullish(),
      }),
    )
    .nullish(),
});
type Order = z.infer<typeof orderAnswer>;

/** The host the credentials belong to, and the token it gave for them. */
interface Session extends Host {
  readonly token: string;
}

async function signInAt(
  host: Host,
  { clientId, clientSecret }: ProcessorCredentials,
): Promise<Session> {
  const { access_token: token } = await callProcessor(
    {
      processor: "paypal",
      method: "POST",
      url: `${host.api}/v1/oauth2/token`,
      authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      body: { form: { grant_type: "client_credentials" } },
    },
    z.object({ access_token: z.string().min(1) }),
  );
  return { ...host, token };
}

/**
 * Nothing in the credentials says their host, and each host refuses the other's: the
 * sandbox is only asked once the live one refused.
 */
async function signIn(credentials: ProcessorCredentials): Promise<Session> {
  try {
    return await signInAt(LIVE, credentials);
  } catch (error) {
    if (!(error instanceof ProcessorError) || error.kind !== "unauthorized") throw error;
  }
  return signInAt(SANDBOX, credentials);
}

async function call<Answer>(
  { api, token }: Session,
  method: "GET" | "POST",
  path: string,
  answer: z.ZodType<Answer>,
  { json, requestId }: { json?: unknown; requestId?: string } = {},
): Promise<Answer> {
  try {
    return await callProcessor(
      {
        processor: "paypal",
        method,
        url: `${api}/v2${path}`,
        authorization: `Bearer ${token}`,
        ...(requestId ? { headers: { "PayPal-Request-Id": requestId } } : {}),
        ...(json === undefined ? {} : { body: { json } }),
      },
      answer,
    );
  } catch (error) {
    // The credentials just signed in: PayPal also answers 401 and 403 for an account it
    // restricts, and for an order of another account.
    if (error instanceof ProcessorError && error.kind === "unauthorized") {
      throw new ProcessorError("refused", error.message);
    }
    throw error;
  }
}

const ORDERS = "/checkout/orders";
const orderPath = (orderId: string) => `${ORDERS}/${encodeURIComponent(orderId)}`;
const holdPath = (holdId: string) => `/payments/authorizations/${encodeURIComponent(holdId)}`;

const readOrder = (session: Session, orderId: string) =>
  call(session, "GET", orderPath(orderId), orderAnswer);

const paymentsOf = (order: Order) =>
  (order.purchase_units ?? []).flatMap(({ payments }) => (payments ? [payments] : []));
const capturesOf = (order: Order) => paymentsOf(order).flatMap(({ captures }) => captures ?? []);
/** The deposit an order blocks: one at the most. */
const authorizationOf = (order: Order) =>
  paymentsOf(order).flatMap(({ authorizations }) => authorizations ?? [])[0];

const isPast = (date: string | null | undefined) => Boolean(date && Date.parse(date) < Date.now());

/** A capture that took the money. Refunded since, it was still taken. */
const TAKEN: ReadonlySet<string> = new Set(["COMPLETED", "PARTIALLY_REFUNDED", "REFUNDED"]);
const NOT_TAKEN: ReadonlySet<string> = new Set(["DECLINED", "FAILED"]);

/** PayPal keeps a hold 29 days, and only promises the money for the first three. */
const HOLD_DAYS = 29;

const pageOf = ({ links }: Order): string | null =>
  links?.find(({ rel }) => rel === "payer-action" || rel === "approve")?.href ?? null;

/** `125.00` EUR, and `125` HUF: PayPal refuses the decimals of some currencies. */
function valueOf(minor: number, currency: string): string {
  const value = toDecimal(minor, currency);
  return paypalManifest.wholeUnits?.has(currency) ? value.replace(/\.00$/, "") : value;
}

export const paypal: PaymentProcessor = {
  manifest: paypalManifest,

  async checkAccount(credentials) {
    // PayPal names no account to an application: signing in proves the pair.
    const { mode } = await signIn(credentials);
    return { mode, name: null, pending: null };
  },

  async createCheckout(credentials, input) {
    const session = await signIn(credentials);
    const locale = LOCALES[input.locale];
    const order = await call(session, "POST", ORDERS, orderAnswer, {
      requestId: input.reference,
      json: {
        intent: input.hold ? "AUTHORIZE" : "CAPTURE",
        purchase_units: [
          {
            custom_id: input.reference,
            description: input.description.slice(0, 127),
            amount: {
              currency_code: input.currency,
              value: valueOf(input.amountMinor, input.currency),
            },
          },
        ],
        payment_source: {
          paypal: {
            experience_context: {
              user_action: "PAY_NOW",
              shipping_preference: "NO_SHIPPING",
              // Opens on PayPal's sign-in or on a card form, as the customer last used it.
              landing_page: "NO_PREFERENCE",
              // No bank transfer that clears days later.
              payment_method_preference: "IMMEDIATE_PAYMENT_REQUIRED",
              ...(locale ? { locale } : {}),
              return_url: input.returnUrl,
              cancel_url: input.cancelUrl,
            },
          },
        },
      },
    });
    const url = pageOf(order);
    if (!url) throw new ProcessorError("unavailable", "paypal: an order came with no page");
    return { checkoutId: order.id, url };
  },

  async readCheckout(credentials, checkoutId) {
    const order = await readOrder(await signIn(credentials), checkoutId);
    const captures = capturesOf(order);
    const taken = captures.find(({ status }) => TAKEN.has(status));
    if (taken) {
      return {
        state: "paid",
        payment: {
          id: taken.id,
          amountMinor: fromDecimal(taken.amount.value, taken.amount.currency_code),
          currency: taken.amount.currency_code.toUpperCase(),
          paidAt: taken.create_time ? new Date(taken.create_time) : null,
        },
      };
    }
    if (captures.some(({ status }) => !NOT_TAKEN.has(status))) return { state: "open", url: null };
    const authorization = authorizationOf(order);
    if (authorization) {
      const { id, status, amount, expiration_time: end } = authorization;
      if (status === "DENIED" || status === "VOIDED") return { state: "closed" };
      if (status !== "CREATED") return { state: "open", url: null };
      return {
        state: "held",
        hold: {
          id,
          amountMinor: fromDecimal(amount.value, amount.currency_code),
          currency: amount.currency_code.toUpperCase(),
          expiresAt: end ? new Date(end) : new Date(Date.now() + HOLD_DAYS * 86_400_000),
        },
      };
    }
    switch (order.status) {
      case "APPROVED":
        return { state: "agreed", hold: order.intent === "AUTHORIZE" };
      case "VOIDED":
        return { state: "closed" };
      case "COMPLETED":
        // PayPal takes one capture per order: once it is declined, nothing else can pay it.
        return captures.length > 0 ? { state: "closed" } : { state: "open", url: null };
      default:
        return { state: "open", url: pageOf(order) };
    }
  },

  async closeCheckout() {
    throw new ProcessorError("refused", "paypal: only a capture pays an order, none closes it");
  },

  async takePayment(credentials, checkoutId, { hold }) {
    const session = await signIn(credentials);
    const path = `${orderPath(checkoutId)}/${hold ? "authorize" : "capture"}`;
    try {
      // PayPal takes one capture per order, however often it is asked. No PayPal-Request-Id:
      // the same one would bring back a first decline once the customer agreed to another card.
      await call(session, "POST", path, z.unknown(), { json: {} });
    } catch (error) {
      if (!(error instanceof ProcessorError) || error.kind !== "refused") throw error;
      const order = await readOrder(session, checkoutId);
      const taken = capturesOf(order).some(({ status }) => !NOT_TAKEN.has(status));
      if (!taken && authorizationOf(order)?.status !== "CREATED") throw error;
    }
  },

  holds: {
    async read(credentials, { checkoutId }) {
      const order = await readOrder(await signIn(credentials), checkoutId);
      const taken = capturesOf(order).filter(({ status }) => !NOT_TAKEN.has(status));
      if (taken.length > 0) {
        const amountMinor = taken.reduce(
          (sum, { amount }) => sum + fromDecimal(amount.value, amount.currency_code),
          0,
        );
        return { state: "captured", amountMinor };
      }
      const hold = authorizationOf(order);
      if (!hold) throw new ProcessorError("unavailable", "paypal: an order lost its hold");
      const over = hold.status === "VOIDED" || hold.status === "DENIED";
      return { state: over || isPast(hold.expiration_time) ? "released" : "held" };
    },

    async capture(credentials, { holdId, currency }, amountMinor) {
      await call(await signIn(credentials), "POST", `${holdPath(holdId)}/capture`, z.unknown(), {
        json: {
          amount: { currency_code: currency, value: valueOf(amountMinor, currency) },
          // Nothing more is taken: PayPal releases the rest.
          final_capture: true,
        },
      });
    },

    async release(credentials, { holdId }) {
      await call(await signIn(credentials), "POST", `${holdPath(holdId)}/void`, z.unknown(), {
        json: {},
      });
    },
  },
};

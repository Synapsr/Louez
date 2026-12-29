import { z } from "zod";

import { type HoldState, type PaymentProcessor, ProcessorError } from "../contract";
import { callProcessor } from "../http";
import { swiklyManifest } from "./swikly.manifest";

interface Host {
  readonly mode: "live" | "test";
  readonly api: string;
}
const LIVE: Host = { mode: "live", api: "https://api.v2.swikly.com/v1" };
const SANDBOX: Host = { mode: "test", api: "https://api.sandbox.swikly.com/v1" };

/** The languages of its page. */
const LANGUAGES: ReadonlySet<string> = new Set(["fr", "en", "es", "it", "nl", "de"]);
/** A deposit nothing answers for any more. The others may still be left, or are. */
const OVER: ReadonlySet<string> = new Set([
  "Canceled",
  "Expired",
  "ExpiredWithoutAcceptance",
  "Released",
]);

const accountsAnswer = z.object({
  accounts: z.array(
    z.object({ id: z.string(), tradeName: z.string().nullish(), currency: z.string() }),
  ),
});
const requestAnswer = z.object({
  request: z.object({
    id: z.string().min(1),
    link: z.url(),
    deposit: z.object({
      id: z.string().min(1),
      status: z.string(),
      amount: z.number().int(),
      expirationDate: z.string().nullish(),
      reclaimSummary: z.object({
        pendingRequestedAmount: z.number(),
        scheduledRequestedAmount: z.number(),
        reclaimedAmount: z.number(),
        // Only for a key that may read it.
        irrecoverableAmount: z.number().nullish(),
      }),
    }),
  }),
});
const fileAnswer = z.object({ file: z.object({ id: z.string().min(1) }) });

type Credentials = Readonly<Record<string, string>>;
type Deposit = z.infer<typeof requestAnswer>["request"]["deposit"];

const call = <Answer>(
  { api }: Host,
  apiKey: string | undefined,
  method: "GET" | "POST",
  path: string,
  answer: z.ZodType<Answer>,
  body?: Parameters<typeof callProcessor>[0]["body"],
) =>
  callProcessor(
    {
      processor: "swikly",
      method,
      url: `${api}${path}`,
      authorization: `Bearer ${apiKey ?? ""}`,
      headers: { "User-Agent": "Louez/1" },
      ...(body ? { body } : {}),
    },
    answer,
  );

/**
 * Asks the host the key belongs to. Nothing in a key says it, and each host refuses the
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

/** The account the store named, among those its key opens. */
async function readAccount({ accountId = "", apiKey }: Credentials) {
  const { host, answer } = await onItsHost((itsHost) =>
    call(itsHost, apiKey, "GET", "/accounts?perPage=100", accountsAnswer),
  );
  // Its settings write an id in lower case, its answers in upper case.
  const account = answer.accounts.find(({ id }) => id.toLowerCase() === accountId.toLowerCase());
  if (!account)
    throw new ProcessorError("unauthorized", "swikly: the key does not open the account");
  return { host, account };
}

const accountPath = ({ accountId = "" }: Credentials, path: string) =>
  `/accounts/${encodeURIComponent(accountId)}${path}`;

/** A request says no currency, which its account keeps: a page's id carries it. */
const checkoutIdOf = (requestId: string, currency: string) => `${requestId}.${currency}`;
const partsOf = (checkoutId: string) => {
  const [requestId = "", currency = ""] = checkoutId.split(".");
  return { path: `/requests/${encodeURIComponent(requestId)}`, currency };
};

const readRequest = (credentials: Credentials, checkoutId: string) => {
  const path = accountPath(credentials, `${partsOf(checkoutId).path}?with=deposit`);
  return onItsHost((host) => call(host, credentials.apiKey, "GET", path, requestAnswer));
};

/** Asks once, on the host that knows the request. */
async function askRequest(
  credentials: Credentials,
  checkoutId: string,
  action: "cancel" | "release",
): Promise<void> {
  const { host } = await readRequest(credentials, checkoutId);
  const path = accountPath(credentials, `${partsOf(checkoutId).path}/${action}`);
  await call(host, credentials.apiKey, "POST", path, z.unknown());
}

/** It charges the card later, in one or several times, and says what it got at the end. */
function holdOf({ status, reclaimSummary: reclaims }: Deposit): HoldState {
  if (reclaims.pendingRequestedAmount + reclaims.scheduledRequestedAmount > 0) {
    return { state: "collecting" };
  }
  if (reclaims.reclaimedAmount > 0 || (reclaims.irrecoverableAmount ?? 0) > 0) {
    return { state: "captured", amountMinor: reclaims.reclaimedAmount };
  }
  return { state: OVER.has(status) ? "released" : "held" };
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * A service for deposits alone: the customer's card is registered on its page, with nothing
 * blocked nor debited, and it charges what the store keeps, up to twenty days after the
 * return. The store needs no payment processor.
 */
export const swikly: PaymentProcessor = {
  manifest: swiklyManifest,

  async checkAccount(credentials, currency) {
    const { host, account } = await readAccount(credentials);
    return {
      mode: host.mode,
      name: account.tradeName ?? null,
      pending: account.currency === currency.toUpperCase() ? null : "no_payment_method",
    };
  },

  async createCheckout(credentials, input) {
    const { host, account } = await readAccount(credentials);
    if (!input.hold || account.currency !== input.currency) {
      throw new ProcessorError("refused", `swikly: takes ${account.currency} deposits only`);
    }
    const [firstName = "", ...lastNames] = input.customer.name.trim().split(/\s+/);
    // It refuses a deposit already past: one asked late still covers today.
    const [from, to] = [input.rental?.from, input.rental?.to].map((day) =>
      day && day > today() ? day : today(),
    );
    const path = accountPath(credentials, "/requests");
    const { request } = await call(host, credentials.apiKey, "POST", path, requestAnswer, {
      json: {
        description: input.description,
        language: LANGUAGES.has(input.locale) ? input.locale : "en",
        // Kept for the store's search, and never shown to the customer, unlike a `customId`.
        freeText: input.reference,
        firstName,
        lastName: lastNames.join(" "),
        email: input.customer.email,
        ...(input.customer.phone ? { phoneNumber: input.customer.phone } : {}),
        redirectUrl: input.returnUrl,
        // Louez writes to the customer.
        sendEmail: false,
        sendSms: false,
        deposit: { startDate: from, endDate: to, amount: input.amountMinor },
      },
    });
    return { checkoutId: checkoutIdOf(request.id, account.currency), url: request.link };
  },

  async readCheckout(credentials, checkoutId) {
    const { deposit, link } = (await readRequest(credentials, checkoutId)).answer.request;
    if (deposit.status === "Accepted" && deposit.expirationDate) {
      return {
        state: "held",
        hold: {
          id: deposit.id,
          amountMinor: deposit.amount,
          currency: partsOf(checkoutId).currency,
          // The end of that day in most of Europe: never the next one anywhere there.
          expiresAt: new Date(`${deposit.expirationDate}T21:59:59Z`),
        },
      };
    }
    return OVER.has(deposit.status) ? { state: "closed" } : { state: "open", url: link };
  },

  async closeCheckout(credentials, checkoutId) {
    await askRequest(credentials, checkoutId, "cancel");
  },

  holds: {
    async read(credentials, { checkoutId }) {
      return holdOf((await readRequest(credentials, checkoutId)).answer.request.deposit);
    },

    async capture(credentials, { checkoutId }, amountMinor, { reason, proof }) {
      if (!proof) throw new ProcessorError("refused", "swikly: keeps nothing without a proof");
      const { host } = await readRequest(credentials, checkoutId);
      const { file } = await call(
        host,
        credentials.apiKey,
        "POST",
        accountPath(credentials, "/files"),
        fileAnswer,
        { file: proof },
      );
      const path = accountPath(credentials, `${partsOf(checkoutId).path}/create_reclaim`);
      await call(host, credentials.apiKey, "POST", path, z.unknown(), {
        json: { target: "deposit", amount: amountMinor, reason, files: [file.id] },
      });
    },

    async release(credentials, { checkoutId }) {
      await askRequest(credentials, checkoutId, "release");
    },
  },
};

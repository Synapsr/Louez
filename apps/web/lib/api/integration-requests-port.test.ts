import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { apiErrorKey } from "@/lib/orpc/errors";

// « Request an integration »: only on an instance Louez hosts, a few times an
// hour per store, and « sent » only once the email or the team's Discord got it.
// Every other module is replaced: nothing is sent, nothing is written. Who may
// ask is the procedure's (packages/api reservation-actions.db.test.ts).

let selfHosted = false;
let allowed = true;
let emailFails = false;
let discordReached = true;
const emails: Array<{ html: string; replyTo?: string }> = [];
const limited: string[] = [];

mock.module("@/lib/hosting", { namedExports: { isSelfHosted: () => selfHosted } });
mock.module("@louez/api/platform/rate-limit", {
  namedExports: {
    consumeRateLimit: async (key: string) => {
      limited.push(key);
      return allowed ? { allowed: true } : { allowed: false, retryAfterSeconds: 60 };
    },
  },
});
mock.module("@/lib/email/client", {
  namedExports: {
    sendEmail: async (message: { html: string; replyTo?: string }) => {
      if (emailFails) throw new Error("smtp down");
      emails.push(message);
    },
  },
});
mock.module("@/lib/discord/platform-notifications", {
  namedExports: { notifyIntegrationRequested: async () => discordReached },
});

/** What the request ended with: null once sent, else the message its author reads. */
const send = async (usage?: string) => {
  // Loaded after the mocks above.
  const { integrationRequestsPort } = await import("./integration-requests-port");
  try {
    await integrationRequestsPort.send({
      tool: "Pennylane",
      usage,
      store: { id: "store_1", name: "Ar Mor", slug: "ar-mor" },
      requesterEmail: "owner@example.com",
    });
    return null;
  } catch (error) {
    return apiErrorKey(error);
  }
};

beforeEach(() => {
  selfHosted = false;
  allowed = true;
  emailFails = false;
  discordReached = true;
  emails.length = 0;
  limited.length = 0;
});

test("a store's request reaches the support, counted against the store", async () => {
  assert.equal(await send("Export <b>daily</b>"), null);
  assert.equal(emails.length, 1);
  const [email] = emails;
  assert.equal(email?.replyTo, "owner@example.com");
  assert.match(email?.html ?? "", /Export &lt;b&gt;daily&lt;\/b&gt;/);
  assert.deepEqual(limited, ["integration-request:store_1"]);
});

test("a self-hosted instance sends none", async () => {
  selfHosted = true;
  assert.equal(await send(), "unauthorized");
  assert.equal(emails.length, 0);
  assert.deepEqual(limited, []);
});

test("past the hour's allowance, nothing is sent", async () => {
  allowed = false;
  assert.equal(await send(), "tooManyRequests");
  assert.equal(emails.length, 0);
});

test("the email failed but Discord got it: still sent", async () => {
  emailFails = true;
  assert.equal(await send(), null);
});

test("neither the email nor Discord got it: an error, not a thank-you", async () => {
  emailFails = true;
  discordReached = false;
  assert.equal(await send(), "generic");
});

import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { hasPermission } from "@louez/utils";

// « Request an integration »: only a member who manages the settings, a few
// times an hour per store, and « sent » only once the email or the team's
// Discord got it. Every other module is replaced: nothing is sent, nothing is
// written.

type Store = { id: string; name: string; slug: string; role: "owner" | "member" };
let current: Store | null = null;
let allowed = true;
let emailFails = false;
let discordReached = true;
const emails: unknown[] = [];
const limited: string[] = [];

mock.module("@/lib/hosting", { namedExports: { isSelfHosted: () => false } });
mock.module("@/lib/demo/refuse-on-demo-store", {
  namedExports: { refuseOnDemoStore: async () => null },
});
mock.module("@/lib/store-context", {
  namedExports: { getCurrentStore: async () => current, hasPermission },
});
mock.module("@/lib/auth", {
  namedExports: { auth: async () => ({ user: { email: "owner@example.com" } }) },
});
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
    sendEmail: async (message: unknown) => {
      if (emailFails) throw new Error("smtp down");
      emails.push(message);
    },
  },
});
mock.module("@/lib/discord/platform-notifications", {
  namedExports: { notifyIntegrationRequested: async () => discordReached },
});

// Loaded after the mocks above.
const requestIntegration = async (input: { tool: string; usage?: string }) =>
  (await import("./request-integration-action")).requestIntegration(input);

const owner: Store = { id: "store_1", name: "Ar Mor", slug: "ar-mor", role: "owner" };

beforeEach(() => {
  current = owner;
  allowed = true;
  emailFails = false;
  discordReached = true;
  emails.length = 0;
  limited.length = 0;
});

test("an owner's request reaches the support, counted against the store", async () => {
  assert.deepEqual(await requestIntegration({ tool: "Pennylane" }), { success: true });
  assert.equal(emails.length, 1);
  assert.deepEqual(limited, ["integration-request:store_1"]);
});

test("a member without « manage settings » can't send one", async () => {
  current = { ...owner, role: "member" };
  assert.deepEqual(await requestIntegration({ tool: "Pennylane" }), {
    error: "errors.permissionDenied",
  });
  assert.equal(emails.length, 0);
  assert.deepEqual(limited, []);
});

test("past the hour's allowance, nothing is sent", async () => {
  allowed = false;
  assert.deepEqual(await requestIntegration({ tool: "Pennylane" }), {
    error: "errors.tooManyRequests",
  });
  assert.equal(emails.length, 0);
});

test("the email failed but Discord got it: still sent", async () => {
  emailFails = true;
  assert.deepEqual(await requestIntegration({ tool: "Pennylane" }), { success: true });
});

test("neither the email nor Discord got it: an error, not a thank-you", async () => {
  emailFails = true;
  discordReached = false;
  assert.deepEqual(await requestIntegration({ tool: "Pennylane" }), { error: "errors.generic" });
});

import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { NextRequest, NextResponse } from "next/server";

// Inside the Louez app, the card Louez bills is never set up: the handoff goes
// back to its page, unchanged, before any provider is reached.

const app = "https://app.louez.test";
const APP_UA = "Mozilla/5.0 (iPhone) LouezApp/1.0.0 (ios; protocol 1)";
let kind = "billing_card_setup";

const row = () => ({ id: "h1", kind, revision: 1 });
const readHandoffLink = mock.fn(async () => ({ ok: true, row: row() }));
const continueHandoff = mock.fn(async () => ({ ok: true, row: row(), state: "state" }));
const launchHandoff = mock.fn(async () => ({
  ok: true,
  redirect: "https://checkout.stripe.com/c/pay/x",
}));

mock.module("@/env", { namedExports: { env: { NEXT_PUBLIC_APP_URL: app } } });
mock.module("next-intl/server", { namedExports: { getLocale: async () => "fr" } });
mock.module("@/lib/auth", { namedExports: { auth: async () => ({ user: { id: "u1" } }) } });
mock.module("@louez/api/services/handoffs", {
  namedExports: {
    continueHandoff,
    launchHandoff,
    readHandoffLink,
    handoffPath: (token: string) => `/handoffs/${token}`,
    handoffDonePath: (id: string) => `/handoffs/done/${id}`,
  },
});
mock.module("@/lib/handoffs/handoff-response", {
  namedExports: {
    handoffPorts: {},
    postedRevision: () => 1,
    redirectTo: (location: string, status: number) =>
      new NextResponse(null, { status, headers: { Location: location } }),
    toLogin: () => new NextResponse(null, { status: 303 }),
  },
});

beforeEach(() => {
  kind = "billing_card_setup";
  for (const fn of [readHandoffLink, continueHandoff, launchHandoff]) fn.mock.resetCalls();
});

const post = async (userAgent: string) => {
  const { POST } = await import("./route");
  const form = new FormData();
  form.set("revision", "1");
  return POST(
    new NextRequest(`${app}/handoffs/abc/continue`, {
      method: "POST",
      body: form,
      headers: { origin: app, "sec-fetch-site": "same-origin", "user-agent": userAgent },
    }),
    { params: Promise.resolve({ token: "abc" }) },
  );
};

test("in the app, the billing card goes back to its page and starts nothing", async () => {
  const response = await post(APP_UA);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/handoffs/abc");
  assert.equal(continueHandoff.mock.callCount(), 0);
  assert.equal(launchHandoff.mock.callCount(), 0);
});

test("in the app, a step that is no purchase continues to its provider", async () => {
  kind = "stripe_connect_onboarding";
  const response = await post(APP_UA);
  assert.equal(response.headers.get("location"), "https://checkout.stripe.com/c/pay/x");
  assert.equal(continueHandoff.mock.callCount(), 1);
});

test("in a browser, the billing card continues as before, without the extra read", async () => {
  const response = await post("Mozilla/5.0 (iPhone) Safari/604.1");
  assert.equal(response.headers.get("location"), "https://checkout.stripe.com/c/pay/x");
  assert.equal(readHandoffLink.mock.callCount(), 0);
  assert.equal(continueHandoff.mock.callCount(), 1);
});

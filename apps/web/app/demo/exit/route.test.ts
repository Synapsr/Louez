import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";

import { ACTIVE_STORE_COOKIE } from "@/lib/active-store-cookie";
import { DEMO_COOKIE } from "@/lib/demo/constants";

const app = "https://app.louez.test";
let owner: string | null;
const signOut = mock.fn(
  async () =>
    new Response(null, {
      headers: { "Set-Cookie": "session=; Max-Age=0; Path=/" },
    }),
);
const getSession = mock.fn(async () => (owner ? { user: { email: owner } } : null));
mock.module("@/env", { namedExports: { env: { NEXT_PUBLIC_APP_URL: app } } });
mock.module("@louez/auth", {
  namedExports: { isTrustedAuthOrigin: async (origin: string) => origin === app },
});
mock.module("@/lib/auth", { namedExports: { authInstance: { api: { getSession, signOut } } } });

beforeEach(() => {
  owner = "visiteur-test@demo.example";
  signOut.mock.resetCalls();
  getSession.mock.resetCalls();
});

const exit = async (origin = app, site = "same-origin") => {
  const { POST } = await import("./route");
  return POST(
    new Request(`${app}/demo/exit`, {
      method: "POST",
      headers: { origin, "sec-fetch-site": site },
    }),
  );
};

test("a demo owner can leave from the app or the storefront and land on login", async () => {
  for (const response of [await exit(), await exit("https://ski.louez.test", "same-site")]) {
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), `${app}/login`);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.cookies.get(DEMO_COOKIE)?.value, "");
    assert.equal(response.cookies.get(ACTIVE_STORE_COOKIE)?.value, "");
    assert.ok(response.headers.getSetCookie().some((cookie) => cookie.startsWith("session=;")));
  }
  assert.equal(signOut.mock.callCount(), 2);
});

test("an expired session or a real owner keeps the active store and is never signed out", async () => {
  for (owner of [null, "owner@example.org"]) {
    const response = await exit();
    assert.equal(response.cookies.get(DEMO_COOKIE)?.value, "");
    assert.equal(response.cookies.has(ACTIVE_STORE_COOKIE), false);
  }
  assert.equal(signOut.mock.callCount(), 0);
});

test("a foreign origin cannot end the demo", async () => {
  assert.equal((await exit("https://other.example", "cross-site")).status, 403);
  assert.equal(getSession.mock.callCount(), 0);
});

test("creating a store ends the demo but still redirects to signup", async () => {
  const { leaveDemo } = await import("@/lib/demo/leave-demo");
  const response = await leaveDemo(new Request(`${app}/demo/signup`), "/signup");
  assert.equal(response.status, 307);
  assert.equal(response.headers.get("location"), `${app}/signup`);
  assert.equal(signOut.mock.callCount(), 1);
});

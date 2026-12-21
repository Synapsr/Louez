import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { mayStartAuthSession, readAuthSessionEnd } from "./auth-session";

const origin = "https://app.louez.io";

describe("mayStartAuthSession", () => {
  it("starts on the dashboard or Stripe's onboarding only", () => {
    assert.equal(mayStartAuthSession(`${origin}/dashboard/settings/payments`, origin), true);
    assert.equal(mayStartAuthSession("https://connect.stripe.com/setup/s/abc", origin), true);
    for (const url of [
      "http://connect.stripe.com/setup/s/abc",
      "https://checkout.stripe.com/c/pay",
      "https://evil.example/",
      "https://app.louez.io.evil.example/",
      "louez://native-return?to=/dashboard",
      "",
    ]) {
      assert.equal(mayStartAuthSession(url, origin), false, url);
    }
  });
});

describe("readAuthSessionEnd", () => {
  it("tells a success with the page it came back to", () => {
    assert.deepEqual(
      readAuthSessionEnd(
        { type: "success", url: "louez://native-return?to=%2Fonboarding%2Fstripe" },
        origin,
      ),
      { ok: true, result: { type: "success", returnPath: "/onboarding/stripe" } },
    );
  });

  it("refuses a success that came back to no page the web may return to", () => {
    for (const url of [
      undefined,
      "louez://native-return",
      "louez://native-return?to=%2Flogin",
      "louez://native-return?to=https%3A%2F%2Fevil.example",
      "louez://other?to=%2Fdashboard",
    ]) {
      assert.equal(readAuthSessionEnd({ type: "success", url }, origin).ok, false, String(url));
    }
  });

  it("tells a closed browser as cancelled or dismissed", () => {
    assert.deepEqual(readAuthSessionEnd({ type: "cancel" }, origin), {
      ok: true,
      result: { type: "cancel", returnPath: null },
    });
    for (const type of ["dismiss", "opened", "locked"]) {
      assert.deepEqual(readAuthSessionEnd({ type }, origin), {
        ok: true,
        result: { type: "dismiss", returnPath: null },
      });
    }
  });
});

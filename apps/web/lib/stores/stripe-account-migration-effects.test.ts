import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { before, beforeEach, describe, test } from "node:test";

import type { EffectSendContext } from "@louez/api/platform/effects";

import type { StripeAccountMigrationEffectDeps } from "./stripe-account-migration-effects";

interface ResolveContext {
  parentURL?: string;
}
type NextResolve = (specifier: string, context: ResolveContext) => { url: string };

// The sender's modules import "server-only", which throws outside Next.
const registerHooks = Reflect.get(nodeModule, "registerHooks");
if (typeof registerHooks !== "function") {
  throw new Error("This test requires node:module registerHooks");
}
registerHooks({
  resolve(specifier: string, context: ResolveContext, nextResolve: NextResolve) {
    if (specifier === "server-only") return { shortCircuit: true, url: "node:module" };
    return nextResolve(specifier, context);
  },
});

// The owner's e-mail once the store moved to a Stripe account of its own, with fakes: it
// goes to the owner, in the store's country's language, with the payouts line only while
// Stripe has not enabled them, links to the payment settings, and goes out once.

describe("the owner's e-mail about the store's own Stripe account", () => {
  type Recipient = Awaited<ReturnType<StripeAccountMigrationEffectDeps["readRecipient"]>>;
  let sent: Array<
    Parameters<StripeAccountMigrationEffectDeps["sendStripeAccountMigratedEmail"]>[0]
  > = [];
  let recipient: Recipient = null;
  let delivered = false;
  let emailConfigured = true;

  const context: EffectSendContext = {
    effectId: "effect_migrated",
    row: { storeId: "store_migrated", reservationId: null, customerId: null },
    signal: new AbortController().signal,
    throwIfAborted: () => {},
    assertClaim: async () => {},
  };

  let send: ReturnType<
    typeof import("./stripe-account-migration-effects").createStripeAccountMigrationEffectSenders
  >["store.stripeAccountMigratedEmail"];

  before(async () => {
    const { createStripeAccountMigrationEffectSenders } =
      await import("./stripe-account-migration-effects");
    send = createStripeAccountMigrationEffectSenders({
      isEmailConfigured: () => emailConfigured,
      isEmailDelivered: async (id) => {
        assert.equal(id, "effect_migrated");
        return delivered;
      },
      readRecipient: async (storeId) => {
        assert.equal(storeId, "store_migrated");
        return recipient;
      },
      sendStripeAccountMigratedEmail: async (input) => {
        sent.push(input);
        return { success: true };
      },
    })["store.stripeAccountMigratedEmail"];
  });

  beforeEach(() => {
    sent = [];
    delivered = false;
    emailConfigured = true;
    recipient = {
      to: "owner@store.test",
      storeName: "Rent & Ride",
      country: "DE",
      primaryColor: "#123456",
    };
  });

  test("goes to the owner, in the store's language, linking to the payment settings", async () => {
    assert.equal(await send({ payoutsEnabled: true }, context), undefined);
    assert.equal(sent.length, 1);
    const [email] = sent;
    assert.equal(email?.id, "effect_migrated", "its log row is keyed on the row");
    assert.equal(email?.to, "owner@store.test");
    assert.equal(email?.storeId, "store_migrated");
    assert.equal(email?.storeName, "Rent & Ride");
    assert.equal(email?.locale, "de");
    assert.equal(email?.payoutsEnabled, true);
    assert.match(email?.ctaUrl ?? "", /\/dashboard\/settings\/payments\?store=store_migrated$/);
  });

  test("says Stripe still checks the bank account while payouts are not enabled", async () => {
    await send({ payoutsEnabled: false }, context);
    assert.equal(sent[0]?.payoutsEnabled, false);
  });

  test("a run after a lost outcome sends nothing again", async () => {
    delivered = true;
    assert.equal(await send({ payoutsEnabled: true }, context), undefined);
    assert.deepEqual(sent, []);
  });

  test("no store, no address: nothing to send", async () => {
    recipient = null;
    assert.deepEqual(await send({ payoutsEnabled: true }, context), { skipped: "store_gone" });
    recipient = { to: null, storeName: "Rent & Ride", country: "FR", primaryColor: undefined };
    assert.deepEqual(await send({ payoutsEnabled: true }, context), { skipped: "no_address" });
    assert.deepEqual(sent, []);
  });

  test("no e-mail service on this instance: given up at once", async () => {
    emailConfigured = false;
    const outcome = await send({ payoutsEnabled: true }, context);
    assert.ok(outcome && "abandoned" in outcome);
    assert.match(outcome.abandoned, /^email_not_configured:/);
    assert.deepEqual(sent, []);
  });
});

import assert from "node:assert/strict";
import { beforeEach, describe, mock, test } from "node:test";

// The server's own events of a store's move to its own Stripe account: a failed switch is
// counted on the store's owner with its code only, and never throws; each step of the
// move carries the store and where it was offered. PostHog and the database are replaced.

const captured: Array<Record<string, unknown>> = [];
mock.module("@/lib/product-analytics/analytics", {
  namedExports: {
    captureProductServerEvent: async (event: Record<string, unknown>) => {
      captured.push(event);
    },
  },
});

let owner: { userId: string } | undefined | Error;
mock.module("@louez/db", {
  namedExports: {
    stores: { id: "stores.id" },
    db: {
      query: {
        stores: {
          findFirst: async () => {
            if (owner instanceof Error) throw owner;
            return owner;
          },
        },
      },
    },
  },
});

const load = () => import("./stripe-account-migration");

beforeEach(() => {
  captured.length = 0;
  owner = { userId: "user_owner" };
});

describe("the server's events of the move", () => {
  test("a failed switch is counted on the owner, with its code and nothing else", async () => {
    const { captureStripeAccountMigrationSwitchFailed } = await load();
    await captureStripeAccountMigrationSwitchFailed({
      storeId: "store_1",
      error: Object.assign(new Error("Deadlock for jane@example.test"), {
        code: "ER_LOCK_DEADLOCK",
      }),
    });
    assert.deepEqual(captured, [
      {
        distinctId: "user_owner",
        event: "stripe_account_migration_switch_failed",
        properties: {
          analytics_area: "core_product",
          analytics_version: 1,
          feature: "stripe_account_migration",
          surface: "server",
          reason_code: "ER_LOCK_DEADLOCK",
          store_id: "store_1",
        },
      },
    ]);
  });

  test("counting a failed switch never throws", async () => {
    const { captureStripeAccountMigrationSwitchFailed } = await load();
    owner = new Error("database unavailable");
    await captureStripeAccountMigrationSwitchFailed({ storeId: "store_1", error: new Error("x") });
    assert.deepEqual(captured, []);
  });

  test("a step of the move carries the store and where it was offered", async () => {
    const { captureStripeAccountMigrationEvent } = await load();
    await captureStripeAccountMigrationEvent({
      distinctId: "user_member",
      storeId: "store_2",
      event: "stripe_account_migration_started",
      properties: { surface: "dashboard_banner", store_id: "another_store" },
    });
    assert.equal(captured[0]?.distinctId, "user_member");
    assert.equal(captured[0]?.event, "stripe_account_migration_started");
    assert.deepEqual(captured[0]?.properties, {
      analytics_area: "core_product",
      analytics_version: 1,
      feature: "stripe_account_migration",
      surface: "dashboard_banner",
      // The store's own id, whatever the properties say.
      store_id: "store_2",
    });
  });
});

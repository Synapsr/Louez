import assert from "node:assert/strict";
import { test } from "node:test";

import { multiStoreDashboardAccess } from "./multi-store-access";

test("self-hosted deployments and platform admins always access the consolidated multi-store view", () => {
  assert.equal(
    multiStoreDashboardAccess({
      billingEnabled: false,
      isPlatformAdmin: false,
      stores: [{ role: "owner", multiStoreDashboard: false, extra: false }],
    }),
    "included",
  );
  assert.equal(
    multiStoreDashboardAccess({
      billingEnabled: true,
      isPlatformAdmin: true,
      stores: [{ role: "platform_admin", multiStoreDashboard: false, extra: false }],
    }),
    "included",
  );
});

test("cloud consolidated multi-store view requires owning at least one Ultra store", () => {
  assert.equal(
    multiStoreDashboardAccess({
      billingEnabled: true,
      isPlatformAdmin: false,
      stores: [
        { role: "owner", multiStoreDashboard: false, extra: false },
        { role: "owner", multiStoreDashboard: false, extra: false },
      ],
    }),
    null,
  );

  // Being a non-owner member of another owner's Ultra store does not grant ownership entitlement.
  assert.equal(
    multiStoreDashboardAccess({
      billingEnabled: true,
      isPlatformAdmin: false,
      stores: [
        { role: "member", multiStoreDashboard: true, extra: false },
        { role: "owner", multiStoreDashboard: false, extra: false },
      ],
    }),
    null,
  );

  // Owning at least one Ultra store unlocks consolidated metrics across the owner's stores.
  assert.equal(
    multiStoreDashboardAccess({
      billingEnabled: true,
      isPlatformAdmin: false,
      stores: [
        { role: "owner", multiStoreDashboard: false, extra: false },
        { role: "owner", multiStoreDashboard: true, extra: false },
      ],
    }),
    "included",
  );
});

test("an owned store with the view as an extra feature opens it, as extra unless a plan gives it", () => {
  assert.equal(
    multiStoreDashboardAccess({
      billingEnabled: true,
      isPlatformAdmin: false,
      stores: [
        { role: "owner", multiStoreDashboard: true, extra: true },
        { role: "owner", multiStoreDashboard: false, extra: false },
      ],
    }),
    "extra",
  );
  // An Ultra store beside it: the plan gives the view.
  assert.equal(
    multiStoreDashboardAccess({
      billingEnabled: true,
      isPlatformAdmin: false,
      stores: [
        { role: "owner", multiStoreDashboard: true, extra: true },
        { role: "owner", multiStoreDashboard: true, extra: false },
      ],
    }),
    "included",
  );
  // The extra feature of a store the user is only a member of: no view.
  assert.equal(
    multiStoreDashboardAccess({
      billingEnabled: true,
      isPlatformAdmin: false,
      stores: [
        { role: "member", multiStoreDashboard: true, extra: true },
        { role: "owner", multiStoreDashboard: false, extra: false },
      ],
    }),
    null,
  );
});

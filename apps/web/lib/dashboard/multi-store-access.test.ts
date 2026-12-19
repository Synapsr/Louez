import assert from "node:assert/strict";
import { test } from "node:test";

import { hasMultiStoreDashboardEntitlement } from "./multi-store-access";

test("self-hosted deployments and platform admins always access the consolidated multi-store view", () => {
  assert.equal(
    hasMultiStoreDashboardEntitlement({
      billingEnabled: false,
      isPlatformAdmin: false,
      stores: [{ role: "owner", multiStoreDashboard: false }],
    }),
    true,
  );
  assert.equal(
    hasMultiStoreDashboardEntitlement({
      billingEnabled: true,
      isPlatformAdmin: true,
      stores: [{ role: "platform_admin", multiStoreDashboard: false }],
    }),
    true,
  );
});

test("cloud consolidated multi-store view requires owning at least one Ultra store", () => {
  assert.equal(
    hasMultiStoreDashboardEntitlement({
      billingEnabled: true,
      isPlatformAdmin: false,
      stores: [
        { role: "owner", multiStoreDashboard: false },
        { role: "owner", multiStoreDashboard: false },
      ],
    }),
    false,
  );

  // Being a non-owner member of another owner's Ultra store does not grant ownership entitlement.
  assert.equal(
    hasMultiStoreDashboardEntitlement({
      billingEnabled: true,
      isPlatformAdmin: false,
      stores: [
        { role: "member", multiStoreDashboard: true },
        { role: "owner", multiStoreDashboard: false },
      ],
    }),
    false,
  );

  // Owning at least one Ultra store unlocks consolidated metrics across the owner's stores.
  assert.equal(
    hasMultiStoreDashboardEntitlement({
      billingEnabled: true,
      isPlatformAdmin: false,
      stores: [
        { role: "owner", multiStoreDashboard: false },
        { role: "owner", multiStoreDashboard: true },
      ],
    }),
    true,
  );
});

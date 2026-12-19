import assert from "node:assert/strict";
import { test } from "node:test";

import type { SQL } from "drizzle-orm";
import { MySqlDialect } from "drizzle-orm/mysql-core";

import {
  setupCustomersWhere,
  setupReservationsWhere,
  type SetupProgressCounts,
} from "./setup-progress";
import { isSetupListShown } from "./util.setup-list";

const render = (condition: SQL | undefined) => new MySqlDialect().sqlToQuery(condition!).sql;

test("a test reservation never ticks a setup step", () => {
  assert.match(render(setupReservationsWhere("store")), /`reservations`\.`is_test` = 0/);
});

test("a test customer never makes the store look like it is renting", () => {
  assert.match(render(setupCustomersWhere("store")), /`customers`\.`is_test` = 0/);
});

const counts = (over: Partial<SetupProgressCounts>): SetupProgressCounts => ({
  activeProductCount: 0,
  customerCount: 0,
  totalReservations: 0,
  completedReservations: 0,
  ...over,
});

test("the setup list shows while the store is new, as prod's home did", () => {
  // Virgin: nothing to rent, nothing booked.
  assert.equal(isSetupListShown(counts({})), true);
  // Building: a catalogue, no customer yet.
  assert.equal(isSetupListShown(counts({ activeProductCount: 3 })), true);
});

test("a store already renting never keeps the setup list", () => {
  assert.equal(
    isSetupListShown(
      counts({
        activeProductCount: 3,
        customerCount: 12,
        totalReservations: 20,
        completedReservations: 18,
      }),
    ),
    false,
  );
});

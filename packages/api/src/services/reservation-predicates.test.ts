import assert from "node:assert/strict";
import { test } from "node:test";

import { MySqlDialect } from "drizzle-orm/mysql-core";

import { pendingReservationSql } from "./reservation-predicates";

test("a pending request is every pending reservation, as the ?status=pending list counts them", () => {
  const { sql, params } = new MySqlDialect().sqlToQuery(pendingReservationSql());

  assert.match(sql, /^`reservations`\.`reservation_status` = \?$/);
  assert.deepEqual(params, ["pending"]);
  // An online checkout underway stays counted: no payment lookup narrows it.
  assert.doesNotMatch(sql, /payments/);
});

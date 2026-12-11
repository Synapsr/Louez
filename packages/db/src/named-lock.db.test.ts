import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { sql } from "drizzle-orm";

import {
  createTestDatabase,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "./testing/test-database";

// Work under a MySQL named lock runs on the connection that holds the lock: its queries
// and its transactions take no second connection from the pool, and the lock is
// another runner's only once the work ended.

describe("work under a named lock (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("./index");

  before(async () => {
    database = await createTestDatabase("named_lock");
    louezDb = await import("./index");
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  /** The connection a query runs on, and the one that holds the lock (null when none). */
  const connections = async (executor: { execute: typeof louezDb.db.execute }, name: string) => {
    const [rows] = await executor.execute(
      sql`SELECT CONNECTION_ID() AS connection, IS_USED_LOCK(${name}) AS holder`,
    );
    const row: unknown = Array.isArray(rows) ? rows[0] : undefined;
    const holder: unknown = Reflect.get(Object(row), "holder");
    return {
      connection: Number(Reflect.get(Object(row), "connection")),
      holder: holder === null ? null : Number(holder),
    };
  };

  test("its queries and its transactions run on the connection that holds the lock", async () => {
    const name = "louez:test:named-lock";
    const result = await louezDb.runUnderNamedLock(name, 5, async (lockedDb) => {
      const query = await connections(lockedDb, name);
      const inTransaction = await lockedDb.transaction((tx) => connections(tx, name));
      return { query, inTransaction };
    });
    assert.ok(result.acquired);
    const { query, inTransaction } = result.value;
    assert.ok(query.holder);
    assert.equal(query.connection, query.holder);
    assert.equal(inTransaction.connection, query.holder);
    // Given back once the work ended.
    assert.equal((await connections(louezDb.db, name)).holder, null);
  });

  test("a second runner of the same name waits, and runs nothing once its timeout passed", async () => {
    const name = "louez:test:named-lock-busy";
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = louezDb.runUnderNamedLock(name, 5, () => held);
    // Let the first take the lock.
    await new Promise((resolve) => setTimeout(resolve, 100));
    let ran = false;
    const second = await louezDb.runUnderNamedLock(name, 1, async () => {
      ran = true;
    });
    assert.deepEqual(second, { acquired: false });
    assert.equal(ran, false);
    release();
    assert.deepEqual(await first, { acquired: true, value: undefined });
  });
});

/**
 * One throwaway MySQL database per test suite.
 *
 * `TEST_DATABASE_URL` points at a MySQL server whose user may create databases.
 * A database name in it is ignored: each suite creates `louez_<suite>_<random>`,
 * points `DATABASE_URL` at it, runs the migrations and drops it in `after`.
 *
 *   describe("…", { skip: skipWithoutTestDatabase() }, () => {
 *     let database: TestDatabase;
 *     before(async () => { database = await createTestDatabase("my_suite"); });
 *     after(async () => { await database?.drop(); });
 *   });
 *
 * Import `@louez/db` only after `createTestDatabase` resolves, with a dynamic
 * `import()`: its pool reads `DATABASE_URL` when the module loads. Loading it
 * also loads the cwd's `.env` files, through migrate.ts. The helper loads
 * migrate.ts first and drops what the files add, so suites see only the shell's
 * variables, as in CI. End the pool before `drop()`. Use one test database per
 * test file.
 *
 * This file reads `process.env` directly because it must run before any env
 * module of the app loads.
 */
import { randomBytes } from "node:crypto";

import mysql from "mysql2/promise";

import { connectionUrl } from "../connection-url.mjs";
import type { RunMigrationsOptions } from "../migrate";

// The owner entry's restart count and lock hook (packages/db reservation-change.ts):
// the races assert no run started over, the exhaustion tests force restarts.
export { reservationChangeTestHooks, type ReservationChangeTestHooks } from "../reservation-lock";

export interface TestDatabase {
  /** The database name, `louez_<suite>_<random>`. */
  name: string;
  /** Its URL, also set as `DATABASE_URL`. */
  url: string;
  /**
   * A raw connection that maps dates as drizzle does (UTC strings), so raw
   * fixtures and drizzle reads agree. The caller ends it.
   */
  connect(): Promise<mysql.Connection>;
  /** Runs the pending migrations. Without a folder, the repo's full set. */
  migrate(options?: RunMigrationsOptions): Promise<void>;
  /** Drops the database. */
  drop(): Promise<void>;
}

const MYSQL_MAX_IDENTIFIER_LENGTH = 64;

/**
 * The `skip` option of a database suite. Skips without `TEST_DATABASE_URL`,
 * except under CI, where the suite runs and fails, so a missing variable cannot
 * turn every database suite into a silent skip.
 */
export function skipWithoutTestDatabase(): string | false {
  if (process.env.TEST_DATABASE_URL || process.env.CI) return false;
  return "TEST_DATABASE_URL is not set";
}

/**
 * Creates the suite's database, sets `DATABASE_URL` to it and migrates it,
 * with the repo's migrations unless `migrationsFolder` is given.
 */
export async function createTestDatabase(
  suite: string,
  options: RunMigrationsOptions = {},
): Promise<TestDatabase> {
  const serverUrl = process.env.TEST_DATABASE_URL;
  if (!serverUrl) {
    throw new Error(
      "TEST_DATABASE_URL is not set. In CI, pass it to the test task (turbo.json passThroughEnv).",
    );
  }

  const name = `louez_${suite.toLowerCase().replace(/[^a-z0-9_]/g, "_")}_${randomBytes(4).toString("hex")}`;
  if (name.length > MYSQL_MAX_IDENTIFIER_LENGTH) {
    throw new Error(`Test database name is too long: ${name}`);
  }

  const server = new URL(serverUrl);
  server.pathname = "/";
  const database = new URL(serverUrl);
  database.pathname = `/${name}`;
  const url = database.toString();

  const onServer = async (statement: string) => {
    const connection = await mysql.createConnection({ uri: connectionUrl(server.toString()) });
    try {
      await connection.query(statement);
    } finally {
      await connection.end();
    }
  };

  await onServer(`CREATE DATABASE \`${name}\``);
  process.env.DATABASE_URL = url;

  // On its first import, migrate.ts loads .env.local and .env from the cwd. It
  // keeps DATABASE_URL, which is already set, but adds the rest of a developer's
  // files. Drop what it adds, so a local run sees the environment CI sees.
  const envBefore = new Set(Object.keys(process.env));
  const { runMigrations } = await import("../migrate");
  for (const key of Object.keys(process.env)) {
    if (!envBefore.has(key)) delete process.env[key];
  }

  const testDatabase: TestDatabase = {
    name,
    url,
    connect: () => mysql.createConnection({ uri: connectionUrl(url), timezone: "Z" }),
    migrate: (migrationOptions) => runMigrations(migrationOptions),
    drop: () => onServer(`DROP DATABASE IF EXISTS \`${name}\``),
  };

  try {
    await testDatabase.migrate(options);
  } catch (error) {
    await testDatabase.drop();
    throw error;
  }
  return testDatabase;
}

/**
 * Starts `calls` while another connection holds the row's lock, and releases it
 * once each call waits on a lock in this database. Each call has then done its
 * reads, so a race test reaches the code that runs under the lock.
 */
export function raceOnLockedRow<T>(
  database: TestDatabase,
  row: { table: string; id: string },
  calls: ReadonlyArray<() => Promise<T>>,
): Promise<T[]> {
  return raceOnOpenTransaction(
    database,
    async (holder) => {
      await holder.query(`SELECT id FROM \`${row.table}\` WHERE id = ? FOR UPDATE`, [row.id]);
    },
    calls,
  );
}

/**
 * Runs `hold` in a transaction on another connection, starts `calls`, and commits
 * once each call waits on a lock in this database. With an insert as `hold`, each
 * call has read before the row existed and loses the race to insert it.
 */
export async function raceOnOpenTransaction<T>(
  database: TestDatabase,
  hold: (holder: mysql.Connection) => Promise<void>,
  calls: ReadonlyArray<() => Promise<T>>,
): Promise<T[]> {
  const holder = await database.connect();
  try {
    await holder.beginTransaction();
    await hold(holder);
    const running = Promise.all(calls.map((call) => call()));
    try {
      await waitForLockWaits(holder, database.name, calls.length);
    } finally {
      // Release the lock even when the wait fails, so the calls can end.
      await holder.commit();
    }
    return await running;
  } finally {
    await holder.end();
  }
}

/** Resolves once `count` transactions of the database wait on a lock; fails after 5 seconds. */
export async function waitForLockWaits(
  connection: mysql.Connection,
  databaseName: string,
  count: number,
): Promise<void> {
  const deadline = Date.now() + 5_000;
  for (;;) {
    const [rows] = await connection.query<mysql.RowDataPacket[]>(
      `SELECT COUNT(DISTINCT ENGINE_TRANSACTION_ID) AS waiting
       FROM performance_schema.data_locks
       WHERE OBJECT_SCHEMA = ? AND LOCK_STATUS = 'WAITING'`,
      [databaseName],
    );
    if (Number(rows[0]?.waiting) >= count) return;
    if (Date.now() > deadline) {
      throw new Error(`Expected ${count} transactions waiting on a lock in ${databaseName}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/** A row lock: its table, and the row's primary key. */
export interface RowLock {
  table: string;
  id: string;
}

/** A transaction of the database that waits on a lock: the rows it waits for, the rows it holds. */
export interface LockWaiter {
  transactionId: string;
  waitsFor: RowLock[];
  holds: RowLock[];
}

/**
 * The transactions of the database that wait on a lock, each with its row
 * locks, granted or waiting, on primary keys. An exclusive lock taken through
 * another index locks the row's primary key too, so these are all the rows it
 * locks for writing. A lock on the gap before a row alone (a range read at
 * REPEATABLE READ takes them) is not a lock on that row, and is left out.
 * Read while a holder keeps the calls waiting, it shows the order in which a
 * call takes its locks, whether or not that order ends in a deadlock.
 */
export async function readLockWaiters(
  connection: mysql.Connection,
  databaseName: string,
): Promise<LockWaiter[]> {
  const [rows] = await connection.query<mysql.RowDataPacket[]>(
    `SELECT ENGINE_TRANSACTION_ID AS transactionId, OBJECT_NAME AS tableName,
            LOCK_DATA AS lockData, LOCK_STATUS AS status
     FROM performance_schema.data_locks
     WHERE OBJECT_SCHEMA = ? AND LOCK_TYPE = 'RECORD' AND INDEX_NAME = 'PRIMARY'
       AND LOCK_MODE NOT LIKE '%,GAP%'`,
    [databaseName],
  );
  const byTransaction = new Map<string, LockWaiter>();
  for (const row of rows) {
    const transactionId = String(row.transactionId);
    // A single-column key reads 'value'; the gap after the last row, "supremum pseudo-record".
    const match = /^'(.*)'$/.exec(String(row.lockData ?? ""));
    if (!match?.[1]) continue;
    const lock = { table: String(row.tableName), id: match[1] };
    const waiter = byTransaction.get(transactionId) ?? { transactionId, waitsFor: [], holds: [] };
    byTransaction.set(transactionId, waiter);
    (row.status === "WAITING" ? waiter.waitsFor : waiter.holds).push(lock);
  }
  return [...byTransaction.values()].filter((waiter) => waiter.waitsFor.length > 0);
}

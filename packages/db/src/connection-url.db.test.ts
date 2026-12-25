import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, test } from "node:test";

import { sql } from "drizzle-orm";
import mysql, { type Connection } from "mysql2/promise";

import { runMigrations } from "./migration-runner.mjs";
import { MIGRATIONS_FOLDER } from "./testing/migrations-folder";
import {
  createTestDatabase,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "./testing/test-database";

// MySQL remembers a password once it has checked it, and forgets it when it restarts.
// An account it has never seen is in the same state as every account after a restart.

describe("first login on a MySQL server (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let connection: Connection;
  const accounts: string[] = [];

  /** The test database's address, for an account that has never logged in. */
  async function addressOfNewAccount(): Promise<string> {
    const user = `louez_${randomBytes(6).toString("hex")}`;
    const password = randomBytes(12).toString("hex");
    await connection.query("CREATE USER ?@'%' IDENTIFIED WITH caching_sha2_password BY ?", [
      user,
      password,
    ]);
    accounts.push(user);
    await connection.query(`GRANT ALL ON \`${database.name}\`.* TO ?@'%'`, [user]);
    const url = new URL(database.url);
    url.username = user;
    url.password = password;
    url.search = ""; // Plain TCP, whatever TEST_DATABASE_URL asks for.
    return url.toString();
  }

  before(async () => {
    database = await createTestDatabase("first_login");
    connection = await database.connect();
  });

  after(async () => {
    for (const user of accounts) await connection.query("DROP USER IF EXISTS ?@'%'", [user]);
    await connection?.end();
    await database?.drop();
  });

  test("mysql2 refuses it with the bare address", async () => {
    await assert.rejects(mysql.createConnection(await addressOfNewAccount()), {
      code: "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED",
    });
  });

  test("the migration runner logs in", async () => {
    await runMigrations({
      databaseUrl: await addressOfNewAccount(),
      migrationsFolder: MIGRATIONS_FOLDER,
    });
  });

  test("the app's pool logs in", async () => {
    process.env.DATABASE_URL = await addressOfNewAccount();
    const { db } = await import("./index");
    try {
      const [rows] = await db.execute(sql`SELECT 1 AS answer`);
      assert.deepEqual(rows, [{ answer: 1 }]);
    } finally {
      await db.$client.end();
    }
  });
});

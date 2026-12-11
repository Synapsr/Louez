import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import type { Connection, RowDataPacket } from "mysql2/promise";

import { REPLAY_DATA_MARKER, runMigrations } from "./migration-runner.mjs";
import {
  createTestDatabase,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "./testing/test-database";

// A run stopped after a migration's CREATE TABLE, before it was recorded: the next run
// finds its table and marks it applied. A migration that opts in runs its data
// statements first; one that does not, such as one whose UPDATE reads a column a later
// statement of it dropped, runs none of them again.

const BREAKPOINT = "--> statement-breakpoint\n";

const MIGRATIONS: ReadonlyArray<readonly [tag: string, sql: string]> = [
  [
    "0000_items",
    "CREATE TABLE `items` (`id` int PRIMARY KEY, `status` varchar(20), `legacy_status` varchar(20));",
  ],
  [
    "0001_marks",
    [
      `${REPLAY_DATA_MARKER}\nCREATE TABLE \`marks\` (\`item_id\` int PRIMARY KEY);\n`,
      "INSERT INTO `marks` (`item_id`)\nSELECT i.`id` FROM `items` i\nWHERE NOT EXISTS (SELECT 1 FROM `marks` m WHERE m.`item_id` = i.`id`);",
    ].join(BREAKPOINT),
  ],
  [
    "0002_audits",
    [
      "CREATE TABLE `audits` (`id` int PRIMARY KEY);\n",
      "UPDATE `items` SET `status` = `legacy_status`;\n",
      "ALTER TABLE `items` DROP COLUMN `legacy_status`;",
    ].join(BREAKPOINT),
  ],
];

const hashOf = (sql: string) => createHash("sha256").update(sql).digest("hex");

/** A migrations folder holding the first `count` of `MIGRATIONS`. */
async function migrationsFolder(root: string, count: number): Promise<string> {
  const folder = path.join(root, String(count));
  await mkdir(path.join(folder, "meta"), { recursive: true });
  const entries = MIGRATIONS.slice(0, count).map(([tag], idx) => ({
    idx,
    version: "5",
    when: 1_700_000_000_000 + idx,
    tag,
    breakpoints: true,
  }));
  await writeFile(
    path.join(folder, "meta", "_journal.json"),
    JSON.stringify({ version: "7", dialect: "mysql", entries }),
  );
  for (const [tag, sql] of MIGRATIONS.slice(0, count)) {
    await writeFile(path.join(folder, `${tag}.sql`), sql);
  }
  return folder;
}

describe(
  "the runner, after a run stopped inside a migration (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let root: string;
    let database: TestDatabase;
    let connection: Connection;

    before(async () => {
      root = await mkdtemp(path.join(tmpdir(), "louez-runner-"));
      database = await createTestDatabase("migration_runner_resume", {
        migrationsFolder: await migrationsFolder(root, 1),
      });
      connection = await database.connect();
      await connection.query(
        "INSERT INTO `items` (`id`, `status`, `legacy_status`) VALUES (1, 'new', 'old'), (2, 'new', 'old')",
      );
      // 0001 stopped after its CREATE TABLE; 0002 after its DROP COLUMN. Neither is
      // recorded.
      await connection.query("CREATE TABLE `marks` (`item_id` int PRIMARY KEY)");
      await connection.query("CREATE TABLE `audits` (`id` int PRIMARY KEY)");
      await connection.query("UPDATE `items` SET `status` = `legacy_status`");
      await connection.query("ALTER TABLE `items` DROP COLUMN `legacy_status`");
    });

    after(async () => {
      await connection?.end();
      await database?.drop();
      if (root) await rm(root, { recursive: true, force: true });
    });

    test("the migration that opts in completes its backfill; the other is recorded as it is", async () => {
      await runMigrations({
        databaseUrl: database.url,
        migrationsFolder: await migrationsFolder(root, 3),
      });

      const [marks] = await connection.query<RowDataPacket[]>(
        "SELECT `item_id` AS itemId FROM `marks` ORDER BY `item_id`",
      );
      assert.deepEqual(
        marks.map((row) => row.itemId),
        [1, 2],
      );
      const [items] = await connection.query<RowDataPacket[]>(
        "SELECT `id`, `status` FROM `items` ORDER BY `id`",
      );
      assert.deepEqual(
        items.map((row) => [row.id, row.status]),
        [
          [1, "old"],
          [2, "old"],
        ],
      );
      const [recorded] = await connection.query<RowDataPacket[]>(
        "SELECT `hash` FROM `__drizzle_migrations`",
      );
      const hashes = new Set(recorded.map((row) => String(row.hash)));
      for (const [tag, sql] of MIGRATIONS) assert.ok(hashes.has(hashOf(sql)), `${tag} is recorded`);

      // Run again: nothing is pending, nothing runs.
      await runMigrations({
        databaseUrl: database.url,
        migrationsFolder: await migrationsFolder(root, 3),
      });
      const [again] = await connection.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS count FROM `__drizzle_migrations`",
      );
      assert.equal(Number(again[0]?.count), 3);
    });
  },
);

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { REPLAY_DATA_MARKER, dataStatementsToReplay } from "./migration-runner.mjs";

// A migration whose table already exists runs its data statements again only when it
// opts in: another may read in an UPDATE what a later statement of it dropped.

const migrationFile = (tag: string) => ({
  sql: readFileSync(new URL(`./migrations/${tag}.sql`, import.meta.url), "utf8").split(
    "--> statement-breakpoint",
  ),
});

test("a migration that opts in runs its INSERT and UPDATE statements again, and nothing else", () => {
  const migration = {
    sql: [
      `${REPLAY_DATA_MARKER}\nCREATE TABLE \`marks\` (\`id\` int PRIMARY KEY);`,
      "-- Every item has its mark.\nINSERT INTO `marks` SELECT `id` FROM `items`;",
      "UPDATE `items` SET `marked` = 1;",
      "CREATE INDEX `marks_idx` ON `marks` (`id`);",
    ],
  };
  assert.deepEqual(dataStatementsToReplay(migration), [migration.sql[1], migration.sql[2]]);
  assert.deepEqual(
    dataStatementsToReplay({
      sql: [`${REPLAY_DATA_MARKER}\nCREATE TABLE \`marks\` (\`id\` int);`],
    }),
    [],
  );
});

test("a migration that does not opt in runs none of its data statements again", () => {
  assert.deepEqual(
    dataStatementsToReplay({
      sql: [
        "CREATE TABLE `audits` (`id` int PRIMARY KEY);",
        "UPDATE `items` SET `status` = `legacy_status`;",
        "ALTER TABLE `items` DROP COLUMN `legacy_status`;",
      ],
    }),
    [],
  );
  // The marker counts only as a line of its own.
  assert.deepEqual(
    dataStatementsToReplay({
      sql: [
        `-- ${REPLAY_DATA_MARKER}\nCREATE TABLE \`marks\` (\`id\` int);`,
        "INSERT INTO `marks` VALUES (1);",
      ],
    }),
    [],
  );
});

test("0122 opts in with its four backfills; 0048, which drops what it reads, does not", () => {
  const stripeAccounts = dataStatementsToReplay(migrationFile("0122_store_stripe_accounts"));
  assert.equal(stripeAccounts.length, 4);
  assert.deepEqual(dataStatementsToReplay(migrationFile("0048_breezy_radioactive_man")), []);
});

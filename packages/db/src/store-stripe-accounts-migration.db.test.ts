import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import type { Connection, RowDataPacket } from "mysql2/promise";

import { runMigrations } from "./migration-runner.mjs";
import { MIGRATIONS_FOLDER, migrationsUpTo } from "./testing/migrations-folder";
import {
  createTestDatabase,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "./testing/test-database";

// Migration 0122 keeps every store's Stripe payments on the account they were taken
// on, and makes each store's connected account its active one. A payment its refund
// operations tie to one account names that account; one they tie to several is left
// without one, as is a payment recorded by hand (cash, check, transfer), or of a
// store with no account. Any other Stripe payment that named no account is given
// its store's. Stores sharing an account each get their row for it, and an account a
// store's payments name that it no longer holds is one it left. A second run changes
// nothing.

const MIGRATION = fileURLToPath(
  new URL("./migrations/0122_store_stripe_accounts.sql", import.meta.url),
);

/** The migration's statements, as the migrator splits them. */
const migrationStatements = async () =>
  (await readFile(MIGRATION, "utf8")).split("--> statement-breakpoint");

/** The rows of an instance, written before 0122 ran. */
async function writeInstanceRows(connection: Connection) {
  await connection.query("SET time_zone = '+00:00'");
  const stores: ReadonlyArray<
    readonly [id: string, account: string | null, createdAt: string, completedAt: string | null]
  > = [
    ["store_a", "acct_a", "2025-01-01 00:00:00", "2026-03-01 10:00:00"],
    ["store_b", null, "2025-01-01 00:00:00", null],
    ["store_c", "acct_shared", "2025-01-01 00:00:00", null],
    ["store_d", "acct_shared", "2025-06-01 00:00:00", null],
    // Moved from acct_e_old to acct_e_new before payments kept their account.
    ["store_e", "acct_e_new", "2025-01-01 00:00:00", "2026-04-01 08:00:00"],
  ];
  for (const [id, account, createdAt, completedAt] of stores) {
    await connection.query(
      `INSERT INTO stores (id, user_id, name, slug, stripe_account_id, stripe_connect_completed_at, created_at, updated_at)
       VALUES (?, 'owner', ?, ?, ?, ?, ?, '2026-02-02 00:00:00')`,
      [id, id, id, account, completedAt, createdAt],
    );
    await connection.query(
      `INSERT INTO reservations
         (id, store_id, customer_id, number, reservation_status, start_date, end_date,
          subtotal_amount, deposit_amount, total_amount)
       VALUES (?, ?, 'customer', ?, 'completed', '2026-02-10 09:00:00', '2026-02-12 09:00:00',
          '80.00', '0.00', '80.00')`,
      [`res_${id}`, id, `res_${id}`],
    );
  }
  const payments: ReadonlyArray<
    readonly [id: string, store: string, method: string, columns: Record<string, string>]
  > = [
    ["a_stripe", "store_a", "stripe", {}],
    ["a_card_intent", "store_a", "card", { stripe_payment_intent_id: "pi_a" }],
    ["a_session", "store_a", "other", { stripe_checkout_session_id: "cs_a" }],
    ["a_charge", "store_a", "other", { stripe_charge_id: "ch_a" }],
    ["a_refund", "store_a", "card", { stripe_refund_id: "re_a" }],
    ["a_cash", "store_a", "cash", {}],
    ["a_check", "store_a", "check", {}],
    ["a_transfer", "store_a", "transfer", {}],
    ["a_named", "store_a", "stripe", { stripe_account_id: "acct_before" }],
    ["b_stripe", "store_b", "stripe", {}],
    ["d_stripe", "store_d", "stripe", {}],
    // Taken on acct_e_old, and refunded there: its refund operation says so.
    ["e_proven", "store_e", "stripe", { stripe_charge_id: "ch_e_proven" }],
    ["e_refund", "store_e", "stripe", { stripe_refund_id: "re_e_proven" }],
    // Refund operations on two accounts: which one took it is not known.
    ["e_ambiguous", "store_e", "stripe", { stripe_charge_id: "ch_e_ambiguous" }],
    ["e_plain", "store_e", "stripe", { stripe_charge_id: "ch_e_plain" }],
  ];
  for (const [id, store, method, columns] of payments) {
    const names = Object.keys(columns);
    await connection.query(
      `INSERT INTO payments (id, reservation_id, amount, payment_type, payment_method, payment_status${names.map((name) => `, ${name}`).join("")})
       VALUES (?, ?, '80.00', 'rental', ?, 'completed'${names.map(() => ", ?").join("")})`,
      [id, `res_${store}`, method, ...Object.values(columns)],
    );
  }
  const operations: ReadonlyArray<
    readonly [id: string, payment: string, account: string, refundPayment: string | null]
  > = [
    ["op_proven", "e_proven", "acct_e_old", "e_refund"],
    ["op_ambiguous_old", "e_ambiguous", "acct_e_old", null],
    ["op_ambiguous_other", "e_ambiguous", "acct_e_other", null],
  ];
  for (const [id, payment, account, refundPayment] of operations) {
    await connection.query(
      `INSERT INTO payment_refund_operations
         (id, store_id, reservation_id, payment_id, stripe_account_id, stripe_charge_id,
          amount_minor, currency, refund_type, reason, status, refund_payment_id)
       VALUES (?, 'store_e', 'res_store_e', ?, ?, ?, 2000, 'EUR', 'rental',
          'requested_by_customer', ?, ?)`,
      [
        id,
        payment,
        account,
        `ch_${payment}`,
        refundPayment ? "succeeded" : "failed",
        refundPayment,
      ],
    );
  }
}

async function paymentAccounts(connection: Connection) {
  const [rows] = await connection.query<RowDataPacket[]>(
    "SELECT id, stripe_account_id AS account FROM payments ORDER BY id",
  );
  return Object.fromEntries(rows.map((row) => [row.id, row.account]));
}

async function storeAccounts(connection: Connection) {
  const [rows] = await connection.query<RowDataPacket[]>(
    `SELECT id, store_id AS storeId, stripe_account_id AS account, status,
            DATE_FORMAT(activated_at, '%Y-%m-%d %H:%i:%s') AS activatedAt
     FROM store_stripe_accounts ORDER BY store_id, stripe_account_id`,
  );
  return rows.map((row) => ({ ...row }));
}

const idOf = (store: string, account: string) =>
  createHash("sha256").update(`${store}:${account}`).digest("hex").slice(0, 21);

const EXPECTED_PAYMENT_ACCOUNTS = {
  a_card_intent: "acct_a",
  a_cash: null,
  a_charge: "acct_a",
  a_check: null,
  a_named: "acct_before",
  a_refund: "acct_a",
  a_session: "acct_a",
  a_stripe: "acct_a",
  a_transfer: null,
  b_stripe: null,
  d_stripe: "acct_shared",
  e_ambiguous: null,
  e_plain: "acct_e_new",
  e_proven: "acct_e_old",
  e_refund: "acct_e_old",
};

const EXPECTED_STORE_ACCOUNTS = [
  {
    id: idOf("store_a", "acct_a"),
    storeId: "store_a",
    account: "acct_a",
    status: "active",
    activatedAt: "2026-03-01 10:00:00",
  },
  // A payment of the store names it: an account the store left, never active since.
  {
    id: idOf("store_a", "acct_before"),
    storeId: "store_a",
    account: "acct_before",
    status: "legacy_refund_only",
    activatedAt: null,
  },
  // Never completed: since its last update. Two stores of one merchant share it.
  {
    id: idOf("store_c", "acct_shared"),
    storeId: "store_c",
    account: "acct_shared",
    status: "active",
    activatedAt: "2026-02-02 00:00:00",
  },
  {
    id: idOf("store_d", "acct_shared"),
    storeId: "store_d",
    account: "acct_shared",
    status: "active",
    activatedAt: "2026-02-02 00:00:00",
  },
  {
    id: idOf("store_e", "acct_e_new"),
    storeId: "store_e",
    account: "acct_e_new",
    status: "active",
    activatedAt: "2026-04-01 08:00:00",
  },
  // Its refund operation names it; the account only an ambiguous payment's
  // operation names is not the store's.
  {
    id: idOf("store_e", "acct_e_old"),
    storeId: "store_e",
    account: "acct_e_old",
    status: "legacy_refund_only",
    activatedAt: null,
  },
];

describe(
  "migration 0122: the stores' Stripe accounts (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let connection: Connection;

    before(async () => {
      database = await createTestDatabase("store_stripe_accounts_migration");
      connection = await database.connect();
      // The test database is migrated already: the rows are written after 0122 ran on
      // empty tables, as an instance's rows were written before.
      await writeInstanceRows(connection);
    });

    after(async () => {
      await connection?.end();
      await database?.drop();
    });

    /** The migration's backfills, as the migrator splits them; its table exists already. */
    async function runBackfills() {
      const statements = (await migrationStatements()).filter((statement) =>
        /^\s*(UPDATE|INSERT)/m.test(statement),
      );
      assert.equal(statements.length, 4);
      for (const statement of statements) await connection.query(statement);
    }

    test("Stripe payments keep the account they were taken on, every store's account is its active one, shared or not, once", async () => {
      await runBackfills();
      const accounts = await paymentAccounts(connection);
      const rows = await storeAccounts(connection);
      await runBackfills();

      assert.deepEqual(accounts, EXPECTED_PAYMENT_ACCOUNTS);
      assert.deepEqual(rows, EXPECTED_STORE_ACCOUNTS);
      // A second run changes nothing.
      assert.deepEqual(await paymentAccounts(connection), accounts);
      assert.deepEqual(await storeAccounts(connection), rows);
    });
  },
);

describe(
  "migration 0122 through the shared runner, stopped after its table was created (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let connection: Connection;
    let before0122: string;

    before(async () => {
      before0122 = await migrationsUpTo("0121_product_delivery_mode");
      database = await createTestDatabase("store_stripe_accounts_resume", {
        migrationsFolder: before0122,
      });
      connection = await database.connect();
      await writeInstanceRows(connection);
      // A run stopped once MySQL created the table, before any backfill ran and before
      // the migration was recorded.
      const [createTable] = await migrationStatements();
      assert.match(createTable ?? "", /CREATE TABLE `store_stripe_accounts`/);
      await connection.query(createTable ?? "");
    });

    after(async () => {
      await connection?.end();
      await database?.drop();
      if (before0122) await rm(before0122, { recursive: true, force: true });
    });

    const recorded = async () => {
      const hash = createHash("sha256")
        .update(await readFile(MIGRATION))
        .digest("hex");
      const [rows] = await connection.query<RowDataPacket[]>(
        "SELECT 1 FROM __drizzle_migrations WHERE hash = ?",
        [hash],
      );
      return rows.length === 1;
    };

    const keys = async () => {
      const [indexes] = await connection.query<RowDataPacket[]>(
        `SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'store_stripe_accounts'
         ORDER BY INDEX_NAME`,
      );
      const [foreignKeys] = await connection.query<RowDataPacket[]>(
        `SELECT CONSTRAINT_NAME AS name, REFERENCED_TABLE_NAME AS referenced, DELETE_RULE AS onDelete
         FROM information_schema.REFERENTIAL_CONSTRAINTS
         WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'store_stripe_accounts'`,
      );
      return {
        indexes: indexes.map((row) => String(row.name)),
        foreignKeys: foreignKeys.map((row) => ({ ...row })),
      };
    };

    test("the table is whole; a backfill refused records nothing; run again, the backfills run and the migration is recorded", async () => {
      assert.deepEqual(await keys(), {
        indexes: [
          "PRIMARY",
          "store_stripe_accounts_store_account_unique",
          "store_stripe_accounts_store_status_idx",
          "store_stripe_accounts_stripe_account_idx",
        ],
        foreignKeys: [
          {
            name: "store_stripe_accounts_store_id_stores_id_fk",
            referenced: "stores",
            onDelete: "CASCADE",
          },
        ],
      });

      // A backfill that fails, as an interruption would: the migration stays pending.
      await connection.query(
        `CREATE TRIGGER refuse_0122 BEFORE UPDATE ON payments FOR EACH ROW
         SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'update refused'`,
      );
      await assert.rejects(
        runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER }),
      );
      assert.equal(await recorded(), false);
      assert.deepEqual(await storeAccounts(connection), []);

      await connection.query("DROP TRIGGER refuse_0122");
      await runMigrations({ databaseUrl: database.url, migrationsFolder: MIGRATIONS_FOLDER });
      assert.equal(await recorded(), true);
      assert.deepEqual(await paymentAccounts(connection), EXPECTED_PAYMENT_ACCOUNTS);
      assert.deepEqual(await storeAccounts(connection), EXPECTED_STORE_ACCOUNTS);
    });
  },
);

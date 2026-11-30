import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import type { Connection, RowDataPacket } from "mysql2/promise";

import {
  createTestDatabase,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "./testing/test-database";

// Migration 0122 keeps every store's Stripe payments on the account they were taken
// on, and makes each store's connected account its active one. A Stripe payment that
// named no account is given its store's; one recorded by hand (cash, check,
// transfer), or of a store with no account, is left without one. Stores sharing an
// account each get their row for it. A second run changes nothing.

const MIGRATION = fileURLToPath(
  new URL("./migrations/0122_store_stripe_accounts.sql", import.meta.url),
);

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
      await connection.query("SET time_zone = '+00:00'");
      const stores: ReadonlyArray<
        readonly [id: string, account: string | null, createdAt: string, completedAt: string | null]
      > = [
        ["store_a", "acct_a", "2025-01-01 00:00:00", "2026-03-01 10:00:00"],
        ["store_b", null, "2025-01-01 00:00:00", null],
        ["store_c", "acct_shared", "2025-01-01 00:00:00", null],
        ["store_d", "acct_shared", "2025-06-01 00:00:00", null],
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
      ];
      for (const [id, store, method, columns] of payments) {
        const names = Object.keys(columns);
        await connection.query(
          `INSERT INTO payments (id, reservation_id, amount, payment_type, payment_method, payment_status${names.map((name) => `, ${name}`).join("")})
           VALUES (?, ?, '80.00', 'rental', ?, 'completed'${names.map(() => ", ?").join("")})`,
          [id, `res_${store}`, method, ...Object.values(columns)],
        );
      }
    });

    after(async () => {
      await connection?.end();
      await database?.drop();
    });

    /** The migration's backfills, as the migrator splits them; its table exists already. */
    async function runBackfills() {
      const statements = (await readFile(MIGRATION, "utf8"))
        .split("--> statement-breakpoint")
        .filter((statement) => /^\s*(UPDATE|INSERT)/m.test(statement));
      assert.equal(statements.length, 2);
      for (const statement of statements) await connection.query(statement);
    }

    async function paymentAccounts() {
      const [rows] = await connection.query<RowDataPacket[]>(
        "SELECT id, stripe_account_id AS account FROM payments ORDER BY id",
      );
      return Object.fromEntries(rows.map((row) => [row.id, row.account]));
    }

    async function storeAccounts() {
      const [rows] = await connection.query<RowDataPacket[]>(
        `SELECT id, store_id AS storeId, stripe_account_id AS account, status,
                DATE_FORMAT(activated_at, '%Y-%m-%d %H:%i:%s') AS activatedAt
         FROM store_stripe_accounts ORDER BY store_id`,
      );
      return rows.map((row) => ({ ...row }));
    }

    const idOf = (store: string, account: string) =>
      createHash("sha256").update(`${store}:${account}`).digest("hex").slice(0, 21);

    test("Stripe payments keep their store's account, every store's account is its active one, shared or not, once", async () => {
      await runBackfills();
      const accounts = await paymentAccounts();
      const rows = await storeAccounts();
      await runBackfills();

      assert.deepEqual(accounts, {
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
      });
      assert.deepEqual(rows, [
        {
          id: idOf("store_a", "acct_a"),
          storeId: "store_a",
          account: "acct_a",
          status: "active",
          activatedAt: "2026-03-01 10:00:00",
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
      ]);
      // A second run changes nothing.
      assert.deepEqual(await paymentAccounts(), accounts);
      assert.deepEqual(await storeAccounts(), rows);
    });
  },
);

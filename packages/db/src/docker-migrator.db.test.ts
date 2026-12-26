import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import type { Connection, RowDataPacket } from "mysql2/promise";

import { MIGRATIONS_FOLDER as MIGRATIONS, migrationsUpTo } from "./testing/migrations-folder";
import {
  createTestDatabase,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "./testing/test-database";

// The Docker migrator image and the app must agree on what is pending. A
// database the app's runner migrated records when each migration ran, later
// than the journal's `when` of the migrations that follow: a runner going by
// `created_at` (drizzle's migrate()) reported them pending, then applied none.

const DOCKER_MIGRATOR = fileURLToPath(new URL("../../../docker/migrate.mjs", import.meta.url));
const execFileAsync = promisify(execFile);

/** Migrations expected since the app's original 0091 baseline. */
const LAST_BEFORE = "0091_reservation_contract_signatures";
const RELEASE = [
  "0092_agent_api_operations",
  "0093_agent_oauth",
  "0094_api_effects",
  "0095_inbox",
  "0096_api_handoffs",
  "0097_api_operation_setup_store",
  "0098_api_jobs",
  "0099_api_handoffs_subject",
  "0100_deposit_hold_release_and_attempt",
  "0101_api_handoffs_revision",
  "0102_api_handoffs_decision",
  "0103_api_handoffs_approval",
  "0104_api_approval_consumption",
  "0105_payment_session_settled",
  "0106_payment_refund_operations",
  "0107_reservation_pricing_facts",
  "0108_deposit_out_of_total",
  "0109_refund_operation_pending",
  "0110_lifecycle_analytics",
  "0111_reservation_sales_channel",
  "0112_plan_offer",
  "0113_test_reservations",
  "0114_store_visibility",
  "0115_google_ads_conversions",
  "0116_ai_visibility",
  "0117_demo_stores",
  "0118_partner_links",
  "0119_store_search_indexing",
  "0120_user_must_change_password",
  "0121_product_delivery_mode",
  "0122_store_stripe_accounts",
  "0123_stripe_migration_banner",
  "0124_reservation_archive",
  "0125_partial_returns",
  "0126_reservation_preparation",
  "0127_deposit_return_deadline",
  "0128_documents_reservation_idx",
  "0129_reservation_item_tulip_insured",
  "0130_store_extra_features",
  "0131_native_push_tokens",
  "0132_native_push_tickets",
  "0133_push_deliveries",
  "0134_native_push_deliveries",
  "0135_ai_data_consents",
  "0136_store_plan_terms",
  "0137_store_credit_grants",
  "0138_reservation_pickup_day_unbilled",
  "0139_reservation_pricing_timezone",
  "0140_traffic_calendar_days",
  "0141_delivery_distance_unit",
  "0142_signed_documents_and_signing_links",
  "0143_reservation_delivery_fee_manual",
  "0144_payment_processors",
  "0145_processor_deposits",
  "0146_deposit_processor",
  "0147_processor_page_refused",
];

interface Journal {
  entries: Array<{ tag: string }>;
}

const hashOf = async (tag: string) =>
  createHash("sha256")
    .update(await readFile(path.join(MIGRATIONS, `${tag}.sql`)))
    .digest("hex");

/** The image runs the script with only the variables it is given. */
const runDockerMigrator = (env: Record<string, string>) =>
  execFileAsync(process.execPath, [DOCKER_MIGRATOR], { env: { PATH: process.env.PATH, ...env } });

describe(
  "Docker migrator after the app's runner (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let connection: Connection;
    let before0092: string;

    before(async () => {
      before0092 = await migrationsUpTo(LAST_BEFORE);
      // Start from a database migrated by the app at startup.
      database = await createTestDatabase("docker_migrator", { migrationsFolder: before0092 });
      connection = await database.connect();
    });

    after(async () => {
      await connection?.end();
      await database?.drop();
      if (before0092) await rm(before0092, { recursive: true, force: true });
    });

    const recordedHashes = async () => {
      const [rows] = await connection.query<RowDataPacket[]>(
        "SELECT hash, created_at FROM __drizzle_migrations",
      );
      return rows.map((row) => ({ hash: String(row.hash), createdAt: Number(row.created_at) }));
    };

    const columnExists = async (table: string, column: string) => {
      const [rows] = await connection.query<RowDataPacket[]>(
        `SELECT 1 FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column],
      );
      return rows.length === 1;
    };

    test("applies every migration after 0091 on a database the app migrated, then has nothing left", async () => {
      const recorded = await recordedHashes();
      const firstReleaseWhen = (
        JSON.parse(await readFile(path.join(MIGRATIONS, "meta", "_journal.json"), "utf8")) as {
          entries: Array<{ tag: string; when: number }>;
        }
      ).entries.find((entry) => entry.tag === RELEASE[0])?.when;
      assert.ok(firstReleaseWhen);
      assert.ok(
        recorded.every((row) => row.createdAt > firstReleaseWhen),
        "the app's runner recorded each migration when it ran, after the release's `when`",
      );

      const run = await runDockerMigrator({
        DATABASE_URL: database.url,
        MIGRATIONS_FOLDER: MIGRATIONS,
      });
      assert.equal(run.stdout.match(/✅ Applied:/g)?.length, RELEASE.length, run.stdout);

      const after = new Set((await recordedHashes()).map((row) => row.hash));
      for (const tag of RELEASE) assert.ok(after.has(await hashOf(tag)), `${tag} is recorded`);
      for (const [table, column] of [
        ["api_operations", "setup_store_id"],
        ["oauth_clients", "client_id"],
        ["api_effects", "seq"],
        ["inbox_acknowledgements", "occurred_at"],
        ["reservations", "schedule_changed_at"],
        ["api_handoffs", "provider_checks"],
        ["api_handoffs", "decision_reason"],
        ["api_jobs", "slot_key"],
        ["payments", "release_owed_at"],
        ["payments", "provider_requested_at"],
        ["payments", "claimed_until"],
        ["payments", "claim_token"],
        ["payments", "stripe_customer_id"],
        ["payments", "session_settled_at"],
        ["stores", "stripe_connect_completed_at"],
        ["users", "first_touch_attribution"],
        ["page_views", "source"],
        ["google_ads_conversions", "click_id"],
        ["page_views", "ai_assistant"],
        ["store_ai_crawls", "hits"],
        ["page_views", "partner_id"],
        ["store_partners", "statement_token"],
        ["partner_bookings", "adjusted_amount"],
        ["partner_payouts", "amount"],
        ["store_partner_settings", "attribution_days"],
        ["store_partners", "notify_bookings"],
        ["store_stripe_accounts", "deauthorized_at"],
        ["reservations", "archived_at"],
        ["reservation_item_returns", "action_key"],
        ["reservation_item_return_units", "downtime_id"],
        ["store_extra_features", "feature"],
        ["native_push_tokens", "session_id"],
        ["native_push_tickets", "device_id"],
        ["push_deliveries", "provider"],
        ["native_push_deliveries", "device_id"],
        ["store_plan_terms", "checkout_until"],
        ["store_credit_grants", "version"],
        ["reservations", "delivery_distance_unit"],
        ["signing_links", "content_hash"],
        ["document_sequences", "next_number"],
        ["reservations", "delivery_fee_manual"],
        ["store_payment_connections", "credentials_encrypted"],
        ["payments", "processor"],
        ["stores", "payment_processor"],
        ["stores", "deposit_processor"],
        ["store_payment_connections", "page_refused_at"],
      ] as const) {
        assert.ok(await columnExists(table, column), `${table}.${column} exists`);
      }

      const [index] = await connection.query<RowDataPacket[]>(
        `SELECT COLUMN_NAME, NON_UNIQUE FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'documents'
         AND INDEX_NAME = 'documents_reservation_idx'`,
      );
      assert.deepEqual(index, [{ COLUMN_NAME: "reservation_id", NON_UNIQUE: 1 }]);
      const [coverage] = await connection.query<RowDataPacket[]>(
        `SELECT IS_NULLABLE, COLUMN_DEFAULT FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reservation_items'
         AND COLUMN_NAME = 'tulip_insured'`,
      );
      assert.deepEqual(coverage, [{ IS_NULLABLE: "YES", COLUMN_DEFAULT: null }]);

      const again = await runDockerMigrator({
        DATABASE_URL: database.url,
        MIGRATIONS_FOLDER: MIGRATIONS,
      });
      assert.match(again.stdout, /No pending migrations/);
      assert.equal(again.stdout.match(/✅ Applied:/g), null);
    });

    test("exits 1 without DATABASE_URL, and when a migration fails", async () => {
      await assert.rejects(
        runDockerMigrator({ MIGRATIONS_FOLDER: MIGRATIONS }),
        (error: unknown) => {
          const failed = error as { code?: number; stderr?: string };
          assert.equal(failed.code, 1);
          assert.match(failed.stderr ?? "", /DATABASE_URL environment variable is not set/);
          return true;
        },
      );

      const broken = await mkdtemp(path.join(tmpdir(), "louez-broken-migration-"));
      try {
        await cp(MIGRATIONS, broken, { recursive: true });
        const journalPath = path.join(broken, "meta", "_journal.json");
        const journal: Journal & { entries: Array<Record<string, unknown>> } = JSON.parse(
          await readFile(journalPath, "utf8"),
        );
        journal.entries.push({ ...journal.entries.at(-1), tag: "9999_broken" });
        await writeFile(journalPath, JSON.stringify(journal));
        await writeFile(
          path.join(broken, "9999_broken.sql"),
          "ALTER TABLE `no_such_table` ADD `x` int;",
        );
        await assert.rejects(
          runDockerMigrator({ DATABASE_URL: database.url, MIGRATIONS_FOLDER: broken }),
          (error: unknown) => {
            const failed = error as { code?: number; stderr?: string };
            assert.equal(failed.code, 1);
            assert.match(failed.stderr ?? "", /Migration failed/);
            return true;
          },
        );
      } finally {
        await rm(broken, { recursive: true, force: true });
      }
    });
  },
);

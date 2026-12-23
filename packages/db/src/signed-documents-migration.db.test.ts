import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import type { Connection, RowDataPacket } from "mysql2/promise";

import { migrationsUpTo } from "./testing/migrations-folder";
import {
  createTestDatabase,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "./testing/test-database";

// Migration 0142 on an instance's contracts: the PDF stored after a signature
// is the one the store served as signed, and becomes version 1 byte for byte.
// A contract stored before its signature, or never signed, gets no version:
// none is made up. Each contract keeps the number it was stored with, and the
// store's series go on from the numbers already given.

const MIGRATION = fileURLToPath(
  new URL("./migrations/0142_signed_documents_and_signing_links.sql", import.meta.url),
);
const STORE = "store_signed_docs";
const OTHER_STORE = "store_other_docs";
const SIGNED_AT = "2026-03-02 10:00:00";

describe(
  "migration 0142: signed contracts kept as their first version (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let folder: string | undefined;
    let database: TestDatabase;
    let connection: Connection;

    async function reservation(
      id: string,
      values: { storeId?: string; signedAt?: string; signer?: string } = {},
    ) {
      await connection.query(
        `INSERT INTO reservations
          (id, store_id, customer_id, number, reservation_status, start_date, end_date,
           subtotal_amount, deposit_amount, total_amount, signed_at, signature_method, signature_ip)
         VALUES (?, ?, 'customer', ?, 'confirmed', '2026-03-10 09:00:00', '2026-03-12 09:00:00',
           '40.00', '0.00', '40.00', ?, ?, ?)`,
        [
          id,
          values.storeId ?? STORE,
          id,
          values.signedAt ?? null,
          values.signedAt ? "checkout" : null,
          values.signedAt ? "203.0.113.7" : null,
        ],
      );
      if (values.signer) {
        await connection.query(
          `INSERT INTO reservation_contract_signatures (id, reservation_id, signer_name, image)
           VALUES (?, ?, ?, 'data:image/png;base64,iVBORw0KGgo=')`,
          [`sig_${id}`, id, values.signer],
        );
      }
    }

    async function storedContract(reservationId: string, number: string, generatedAt: string) {
      await connection.query(
        `INSERT INTO documents (id, reservation_id, document_type, number, file_url, file_name, cgv_snapshot, generated_at)
         VALUES (?, ?, 'contract', ?, ?, ?, '<p>CGV</p>', ?)`,
        [
          `doc_${reservationId}`,
          reservationId,
          number,
          `data:application/pdf;base64,${Buffer.from(`%PDF ${reservationId}`).toString("base64")}`,
          `contrat-${reservationId}.pdf`,
          generatedAt,
        ],
      );
    }

    before(async () => {
      folder = await migrationsUpTo("0138_reservation_pickup_day_unbilled");
      database = await createTestDatabase("signed_documents_migration", {
        migrationsFolder: folder,
      });
      connection = await database.connect();
      await connection.query("SET time_zone = '+00:00'");

      // Stored after its signature: what the store served as signed.
      await reservation("res_after", { signedAt: SIGNED_AT, signer: "Ada Lovelace" });
      await storedContract("res_after", "2026-0007", "2026-03-02 10:05:00");
      // Stored before its signature: not the PDF signed.
      await reservation("res_before", { signedAt: SIGNED_AT });
      await storedContract("res_before", "2026-0003", "2026-03-01 08:00:00");
      // Signed, never stored.
      await reservation("res_none", { signedAt: SIGNED_AT });
      // Stored, never signed.
      await reservation("res_unsigned");
      await storedContract("res_unsigned", "2025-0042", "2025-12-30 08:00:00");
      // Another store's numbers are its own.
      await reservation("res_other", { storeId: OTHER_STORE });
      await storedContract("res_other", "2026-0001", "2026-02-01 08:00:00");

      // Reports, numbered by their count in the year until now.
      for (const [id, reservationId, type, createdAt] of [
        ["ins_a", "res_after", "departure", "2026-02-01 08:00:00"],
        ["ins_b", "res_after", "return", "2026-03-01 08:00:00"],
        ["ins_c", "res_before", "departure", "2025-11-01 08:00:00"],
      ] as const) {
        await connection.query(
          `INSERT INTO inspections (id, store_id, reservation_id, inspection_type, inspection_status, created_at)
           VALUES (?, ?, ?, ?, 'completed', ?)`,
          [id, STORE, reservationId, type, createdAt],
        );
      }

      const sql = await readFile(MIGRATION, "utf8");
      for (const statement of sql.split("--> statement-breakpoint")) {
        await connection.query(statement);
      }
    });

    after(async () => {
      await connection?.end();
      await database?.drop();
      if (folder) await rm(folder, { recursive: true, force: true });
    });

    test("only the contract stored after its signature becomes version 1, byte for byte", async () => {
      const [rows] = await connection.query<RowDataPacket[]>(
        `SELECT reservation_id AS reservationId, version, number, file_url AS fileUrl,
           file_name AS fileName, cgv_snapshot AS cgv, signed_at AS signedAt,
           signer_name AS signerName, signature_method AS method, signature_ip AS ip,
           content_hash AS contentHash
         FROM documents WHERE version IS NOT NULL`,
      );
      assert.equal(rows.length, 1);
      const [version] = rows;
      assert.ok(version);
      assert.deepEqual(
        { ...version, signedAt: (version.signedAt as Date).toISOString() },
        {
          reservationId: "res_after",
          version: 1,
          number: "2026-0007",
          fileUrl: `data:application/pdf;base64,${Buffer.from("%PDF res_after").toString("base64")}`,
          fileName: "contrat-res_after.pdf",
          cgv: "<p>CGV</p>",
          signedAt: "2026-03-02T10:00:00.000Z",
          signerName: "Ada Lovelace",
          method: "checkout",
          ip: "203.0.113.7",
          // What the PDF printed is not known: no fingerprint is made up.
          contentHash: null,
        },
      );

      const [working] = await connection.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS count FROM documents WHERE version IS NULL",
      );
      assert.equal(Number(working[0]?.count), 4, "the stored contracts stay as they were");
    });

    test("each contract keeps its number, and each series goes on after the last one given", async () => {
      const [numbers] = await connection.query<RowDataPacket[]>(
        "SELECT id, contract_number AS number FROM reservations ORDER BY id",
      );
      assert.deepEqual(Object.fromEntries(numbers.map((row) => [row.id, row.number])), {
        res_other: "2026-0001",
        res_before: "2026-0003",
        res_none: null,
        res_after: "2026-0007",
        res_unsigned: "2025-0042",
      });

      const [sequences] = await connection.query<RowDataPacket[]>(
        `SELECT store_id AS storeId, series, year, next_number AS next
         FROM document_sequences ORDER BY store_id, series, year`,
      );
      assert.deepEqual(
        sequences.map((row) => ({ ...row })),
        [
          { storeId: OTHER_STORE, series: "contract", year: 2026, next: 2 },
          { storeId: STORE, series: "contract", year: 2025, next: 43 },
          { storeId: STORE, series: "contract", year: 2026, next: 8 },
          { storeId: STORE, series: "inspection", year: 2025, next: 2 },
          { storeId: STORE, series: "inspection", year: 2026, next: 3 },
        ],
      );
    });
  },
);

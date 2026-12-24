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

// Migration 0142 on an instance's contracts: a reservation's stored contract is
// its oldest working copy, the one every later download read and wrote again.
// Stored after the signature, it is the one the store served as signed, and
// becomes version 1 byte for byte. A contract stored before its signature, or
// never signed, gets no version: none is made up; nor does one of two copies
// both stored after the signature, of which neither is known to be the one
// served. Each contract keeps its stored copy's number, the store's series go
// on after every number already printed, and each signature keeps the terms it
// stood on.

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

    async function storedContract(
      reservationId: string,
      number: string,
      generatedAt: string,
      id = `doc_${reservationId}`,
    ) {
      await connection.query(
        `INSERT INTO documents (id, reservation_id, document_type, number, file_url, file_name, cgv_snapshot, generated_at)
         VALUES (?, ?, 'contract', ?, ?, ?, '<p>CGV</p>', ?)`,
        [
          id,
          reservationId,
          number,
          `data:application/pdf;base64,${Buffer.from(`%PDF ${id}`).toString("base64")}`,
          `contrat-${reservationId}.pdf`,
          generatedAt,
        ],
      );
    }

    before(async () => {
      folder = await migrationsUpTo("0141_delivery_distance_unit");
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
      // Two copies stored after the signature, by downloads at the same moment:
      // which one the customer was served is not known.
      await reservation("res_twice", { signedAt: SIGNED_AT });
      await storedContract("res_twice", "2026-0004", "2026-03-02 10:01:00", "doc_twice_a");
      await storedContract("res_twice", "2026-0009", "2026-03-02 10:01:00", "doc_twice_b");
      // Its oldest copy stored after the signature, a newer one before it.
      await reservation("res_pair", { signedAt: SIGNED_AT });
      await storedContract("res_pair", "2026-0002", "2026-03-02 11:00:00", "doc_pair_a");
      await storedContract("res_pair", "2026-0006", "2026-03-01 09:00:00", "doc_pair_b");
      await connection.query(
        `INSERT INTO reservation_items (id, reservation_id, product_id, quantity, unit_price, deposit_per_unit, total_price, product_snapshot)
         VALUES ('item_after_b', 'res_after', 'kayak', 2, '10.00', '0.00', '20.00', '{"name":"Kayak"}'),
                ('item_after_a', 'res_after', 'paddle', 1, '20.00', '0.00', '20.00', '{"name":"Paddle"}')`,
      );
      await connection.query(
        `INSERT INTO customers (id, store_id, email, first_name, last_name, address, city, postal_code)
         VALUES ('customer', ?, 'ada@example.test', 'Ada', 'Lovelace', '12 rue des Lilas', 'Lyon', '69001')`,
        [STORE],
      );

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

    test("only a reservation's one copy stored after its signature becomes version 1, byte for byte", async () => {
      const [rows] = await connection.query<RowDataPacket[]>(
        `SELECT reservation_id AS reservationId, version, number, file_url AS fileUrl,
           file_name AS fileName, cgv_snapshot AS cgv, signed_at AS signedAt,
           signer_name AS signerName, signature_method AS method, signature_ip AS ip,
           content_hash AS contentHash
         FROM documents WHERE version IS NOT NULL ORDER BY reservation_id`,
      );
      assert.deepEqual(
        rows.map((row) => row.reservationId),
        ["res_after", "res_pair"],
        "neither copy of res_twice is made a version",
      );
      const [version, pair] = rows;
      assert.ok(version && pair);
      assert.equal(
        pair.fileUrl,
        `data:application/pdf;base64,${Buffer.from("%PDF doc_pair_a").toString("base64")}`,
      );
      assert.equal(pair.number, "2026-0002");
      assert.deepEqual(
        { ...version, signedAt: (version.signedAt as Date).toISOString() },
        {
          reservationId: "res_after",
          version: 1,
          number: "2026-0007",
          fileUrl: `data:application/pdf;base64,${Buffer.from("%PDF doc_res_after").toString("base64")}`,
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
      assert.equal(Number(working[0]?.count), 8, "the stored contracts stay as they were");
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
        // The stored copy's, in either case.
        res_twice: "2026-0004",
        res_pair: "2026-0002",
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
          // A number printed on a copy that is not the stored one stays taken.
          { storeId: STORE, series: "contract", year: 2026, next: 10 },
          { storeId: STORE, series: "inspection", year: 2025, next: 2 },
          { storeId: STORE, series: "inspection", year: 2026, next: 3 },
        ],
      );
    });

    test("each signature keeps the terms it stood on, which no fingerprint recorded", async () => {
      const [rows] = await connection.query<RowDataPacket[]>(
        "SELECT id, legacy_signed_terms AS terms FROM reservations ORDER BY id",
      );
      const terms = Object.fromEntries(rows.map((row) => [row.id, row.terms]));
      assert.equal(terms.res_unsigned, null, "an unsigned contract has none");
      assert.equal(terms.res_other, null);
      const after = terms.res_after as { items: Array<{ id: string }> };
      assert.deepEqual(
        { ...after, items: [...after.items].sort((a, b) => a.id.localeCompare(b.id)) },
        {
          start: "2026-03-10 09:00:00",
          end: "2026-03-12 09:00:00",
          currency: null,
          amounts: {
            subtotal: "40.00",
            deposit: "0.00",
            total: "40.00",
            deliveryFee: "0.00",
            discount: "0.00",
            subtotalExclTax: null,
            tax: null,
            taxRate: null,
            insurance: null,
          },
          outbound: { method: "store", address: null, city: null, postalCode: null },
          return: { method: "store", address: null, city: null, postalCode: null },
          items: [
            { id: "item_after_a", quantity: 1, unitPrice: "20.00", totalPrice: "20.00" },
            { id: "item_after_b", quantity: 2, unitPrice: "10.00", totalPrice: "20.00" },
          ],
          customer: {
            firstName: "Ada",
            lastName: "Lovelace",
            address: "12 rue des Lilas",
            city: "Lyon",
            postalCode: "69001",
          },
        },
      );
      assert.deepEqual((terms.res_none as { items: unknown[] }).items, [], "no line, none");
    });
  },
);

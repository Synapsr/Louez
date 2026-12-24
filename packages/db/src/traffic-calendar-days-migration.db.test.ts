import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { after, before, describe, test } from "node:test";

import type { Connection, RowDataPacket } from "mysql2/promise";

import { migrationsUpTo } from "./testing/migrations-folder";
import {
  createTestDatabase,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "./testing/test-database";

// Migration 0140 keys the traffic rollups an instance already has by calendar day, at
// midnight UTC, and marks those whose raw traffic is still kept as left to count, so
// the hourly job counts them again on each store's own calendar.

const MS_PER_DAY = 86_400_000;

/** Midnight UTC, `days` days ago. */
const daysAgo = (days: number) =>
  new Date(Math.floor(Date.now() / MS_PER_DAY) * MS_PER_DAY - days * MS_PER_DAY);

const hoursAfter = (date: Date, hours: number) => new Date(date.getTime() + hours * 3_600_000);

describe(
  "migration 0140: traffic by calendar day (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let connection: Connection;
    let before0140: string;

    // Each store's rows as a server at this offset from UTC wrote them, at its own midnight.
    const SERVERS = [
      { store: "utc", offset: 0 },
      { store: "paris", offset: 2 },
      { store: "los_angeles", offset: -7 },
      { store: "kolkata", offset: 5.5 },
    ];
    const DAYS = [400, 30, 1];

    before(async () => {
      before0140 = await migrationsUpTo("0139_reservation_pricing_timezone");
      database = await createTestDatabase("traffic_calendar_days", {
        migrationsFolder: before0140,
      });
      connection = await database.connect();
      for (const { store, offset } of SERVERS) {
        for (const day of DAYS) {
          const date = hoursAfter(daysAgo(day), -offset);
          const rolledUpAt = hoursAfter(daysAgo(day - 1), 2);
          await connection.query(
            `INSERT INTO daily_stats (id, store_id, date, page_views, updated_at)
             VALUES (?, ?, ?, ?, ?)`,
            [`${store}_${day}`, store, date, day, rolledUpAt],
          );
          await connection.query(
            `INSERT INTO product_stats (id, store_id, product_id, date, views, updated_at)
             VALUES (?, ?, 'bike', ?, ?, ?)`,
            [`${store}_${day}`, store, date, day, rolledUpAt],
          );
        }
      }
      await database.migrate();
    });

    after(async () => {
      await connection?.end();
      await database?.drop();
      if (before0140) await rm(before0140, { recursive: true, force: true });
    });

    test("every row keeps its figures, at midnight UTC of the day it counted", async () => {
      for (const [table, figure] of [
        ["daily_stats", "page_views"],
        ["product_stats", "views"],
      ]) {
        const [rows] = await connection.query<RowDataPacket[]>(
          `SELECT store_id AS store, date, ${figure} AS figure FROM ${table}
           ORDER BY store_id, date`,
        );
        assert.deepEqual(
          rows.map((row) => ({ ...row })),
          SERVERS.map(({ store }) => store)
            .sort()
            .flatMap((store) => DAYS.map((day) => ({ store, date: daysAgo(day), figure: day }))),
          table,
        );
      }
    });

    test("only the days still held in raw are left to count again", async () => {
      const [rows] = await connection.query<RowDataPacket[]>(
        "SELECT date, updated_at AS updatedAt FROM daily_stats WHERE store_id = 'paris' ORDER BY date",
      );
      assert.deepEqual(
        rows.map((row) => row.updatedAt),
        [hoursAfter(daysAgo(399), 2), daysAgo(30), daysAgo(1)],
      );
    });
  },
);

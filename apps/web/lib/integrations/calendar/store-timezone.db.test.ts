import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// What leaves Louez for another calendar or a chat says the store's time: a
// 9 AM pickup in Los Angeles is at 9 AM there, wherever the server runs.

// The modules import Next.js-only guards.
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    return specifier === "server-only"
      ? { url: "node:module", shortCircuit: true }
      : next(specifier, context);
  },
});

const STORE = "store_los_angeles";
const RESERVATION = "res_los_angeles";
const TOKEN = "ics-token";
// 15 August 2026 at 9:00, back on the 16th at 21:00: the 17th in UTC.
const PICKUP = new Date("2026-08-15T16:00:00.000Z");
const RETURN = new Date("2026-08-17T04:00:00.000Z");

describe("a Los Angeles store's calendars (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");

  before(async () => {
    database = await createTestDatabase("calendar_timezone");
    louezDb = await import("@louez/db");
    const { db } = louezDb;
    await db.insert(louezDb.users).values({ id: "owner_la", email: "owner@la.test" });
    await db.insert(louezDb.stores).values({
      id: STORE,
      userId: "owner_la",
      name: "Bay Kayaks",
      slug: "bay-kayaks",
      icsToken: TOKEN,
      settings: {
        reservationMode: "request",
        advanceNoticeMinutes: 0,
        country: "US",
        currency: "USD",
        timezone: "America/Los_Angeles",
      },
    });
    await db.insert(louezDb.customers).values({
      id: "customer_la",
      storeId: STORE,
      email: "ada@la.test",
      firstName: "Ada",
      lastName: "Lovelace",
    });
    await db.insert(louezDb.reservations).values({
      id: RESERVATION,
      storeId: STORE,
      customerId: "customer_la",
      number: "2026-0001",
      status: "confirmed",
      startDate: PICKUP,
      endDate: RETURN,
      subtotalAmount: "50.00",
      depositAmount: "0.00",
      totalAmount: "50.00",
      currency: "USD",
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  test("the ICS feed names the store's zone and keeps the real moment", async () => {
    const { GET } = await import("@/app/api/calendar/ics/route");
    const response = await GET(
      new Request(`https://louez.test/api/calendar/ics?store=${STORE}&token=${TOKEN}`),
    );
    const lines = (await response.text()).split("\r\n");
    assert.ok(lines.includes("X-WR-TIMEZONE:America/Los_Angeles"));
    assert.ok(lines.includes("DTSTART:20260815T160000Z"));
    assert.ok(lines.includes("DTEND:20260817T040000Z"));
  });

  test("the Google Calendar event is in the store's zone", async () => {
    const { buildReservationCalendarEventPayload } = await import("./calendar-event-payload");
    const { event } = await buildReservationCalendarEventPayload({
      reservationId: RESERVATION,
      syncPendingReservations: true,
      cancelledReservationBehavior: "show",
    });
    assert.equal(event?.timezone, "America/Los_Angeles");
    assert.equal(event?.startDate.getTime(), PICKUP.getTime());
  });

  test("the Discord message gives the store's days", async (t) => {
    const { sendNewReservationDiscord } = await import("@/lib/discord/notifications");
    const bodies: string[] = [];
    t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
      bodies.push(String(init.body));
      return new Response(null, { status: 204 });
    });
    const context = (timezone: string) => ({
      store: {
        id: STORE,
        name: "Bay Kayaks",
        discordWebhookUrl: "https://discord.test/hook",
        timezone,
      },
      reservation: {
        id: RESERVATION,
        number: "2026-0001",
        startDate: PICKUP,
        endDate: RETURN,
        totalAmount: 50,
        currency: "USD",
      },
      customer: { firstName: "Ada", lastName: "Lovelace", email: "ada@la.test" },
    });
    await sendNewReservationDiscord(context("America/Los_Angeles"));
    await sendNewReservationDiscord(context("Europe/Paris"));
    const dates = bodies.map(
      (body) =>
        (
          JSON.parse(body) as { embeds: [{ fields: Array<{ name: string; value: string }> }] }
        ).embeds[0].fields.find((field) => field.name === "Dates")?.value,
    );
    assert.match(dates[0] ?? "", /^\D*15\D.*\b16\b/);
    assert.match(dates[1] ?? "", /^\D*15\D.*\b17\b/);
  });
});

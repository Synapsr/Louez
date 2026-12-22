import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import type { RouterClient } from "@orpc/server";
import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import type { BaseContext } from "../../context";
import { createMemoryStorage } from "../../platform/memory-storage";
import type { ApiEvent, ApiPorts } from "../../platform/ports";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// A dashboard session, read from a test header: Better Auth stays out.
const SESSION_HEADER = "x-test-session-user";
mock.module("@louez/auth", {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@ra.test` } } : null;
        },
      },
    },
  },
});

// The dashboard's own actions around a reservation, its invoices and its
// integrations: who may run each, that another store's record is not found, and
// what the main path writes or asks the app for. The app's ports are fakes that
// note what they were asked (apps/web lib/api/*-port.ts hold the real ones).

const OWNER = "ra_owner";
const MEMBER = "ra_member";
const STORE = "ra_store_000000000001";
const OTHER_STORE = "ra_store_000000000002";
const START = new Date("2030-06-01T09:00:00.000Z");
const END = new Date("2030-06-03T09:00:00.000Z");

const loadRouters = async () => ({
  customers: (await import("./customers")).dashboardCustomersRouter,
  reservations: await import("./reservation-actions"),
  integrations: {
    ...(await import("./calendar-feed")),
    request: (await import("./integration-requests")).requestIntegration,
  },
  purchaseInvoices: (await import("./purchase-invoices")).dashboardPurchaseInvoicesRouter,
  sms: (await import("./sms")).dashboardSmsRouter,
});
type Client = RouterClient<Awaited<ReturnType<typeof loadRouters>>>;

describe(
  "the dashboard's reservation actions (database)",
  {
    skip: skipWithoutTestDatabase(),
  },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let client: (user: string, headers?: Record<string, string>) => Client;
    let counter = 0;
    const events: ApiEvent[] = [];
    const asked: Array<{ port: string; input?: unknown }> = [];
    const nextId = (prefix: string) =>
      `${prefix}_${String(++counter).padStart(20 - prefix.length, "0")}`;

    const note =
      <T>(port: string, answer: T) =>
      async (input?: unknown): Promise<T> => {
        asked.push({ port, input });
        return answer;
      };
    const ports: ApiPorts = {
      planFeatures: async () => ({ apiAccess: true }),
      runReservationEffects: async () => {},
      insurance: { createContract: async () => null, cancelContract: async () => {} },
      newStores: createTestNewStores(),
      dispatchEffects: () => {},
      storage: createMemoryStorage(),
      urls: createTestUrls(),
      afterCommit: (event) => void events.push(event),
      invoices: {
        generateForReservation: note("invoices.generate", { generatedCount: 2 }),
        recheckTransmission: note("invoices.recheck", { transmissionStatus: "sent" as const }),
      },
      purchaseInvoices: {
        acknowledge: note("purchaseInvoices.acknowledge", undefined),
        accept: note("purchaseInvoices.accept", undefined),
        refuse: note("purchaseInvoices.refuse", undefined),
        sync: note("purchaseInvoices.sync", undefined),
      },
      integrationRequests: { send: note("integrationRequests.send", undefined) },
      smsTopup: { createCheckout: note("smsTopup.createCheckout", { url: "https://pay.test/1" }) },
    };

    before(async () => {
      database = await createTestDatabase("api_reservation_actions");
      louezDb = await import("@louez/db");
      const { createRouterClient } = await import("@orpc/server");
      const routers = await loadRouters();
      client = (user, headers = {}) => {
        const context: BaseContext = {
          headers: new Headers({
            [SESSION_HEADER]: user,
            cookie: `louez_active_store=${STORE}`,
            ...headers,
          }),
          transport: "rpc",
          ports,
          receipt: {},
        };
        return createRouterClient(routers, { context, path: ["dashboard"] });
      };

      await louezDb.db.insert(louezDb.users).values([
        { id: OWNER, email: "owner@ra.test" },
        { id: MEMBER, email: "member@ra.test" },
      ]);
      const store = (id: string, slug: string) => ({
        id,
        userId: OWNER,
        name: slug,
        slug,
        settings: {
          reservationMode: "request" as const,
          advanceNoticeMinutes: 0,
          currency: "EUR",
          turnoverBufferMinutes: 120,
        },
        onboardingCompleted: true,
      });
      await louezDb.db
        .insert(louezDb.stores)
        .values([store(STORE, "ra-store"), store(OTHER_STORE, "ra-other")]);
      await louezDb.db.insert(louezDb.storeMembers).values([
        { storeId: STORE, userId: OWNER, role: "owner" },
        { storeId: STORE, userId: MEMBER, role: "member" },
      ]);
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(() => {
      events.length = 0;
      asked.length = 0;
    });

    /** What a refused call answers: its stable code, the dashboard's key and its facts. */
    async function refusal(call: Promise<unknown>) {
      try {
        await call;
      } catch (error) {
        const { data } = error as {
          data?: { code?: string; i18nKey?: string; details?: Record<string, unknown> };
        };
        return data ?? {};
      }
      assert.fail("the call went through");
    }

    /** A confirmed reservation of one tracked bike, which holds the first of its three units. */
    async function reservation(storeId = STORE, window = { start: START, end: END }) {
      const { db } = louezDb;
      const customerId = nextId("cus");
      await db.insert(louezDb.customers).values({
        id: customerId,
        storeId,
        email: `${customerId}@ra.test`,
        firstName: "Ada",
        lastName: "Test",
      });
      const productId = nextId("prd");
      await db.insert(louezDb.products).values({
        id: productId,
        storeId,
        name: "Bike",
        price: "10.00",
        pricingMode: "day",
        trackUnits: true,
        quantity: 3,
        status: "active",
      });
      const units = [nextId("unt"), nextId("unt"), nextId("unt")] as const;
      await db
        .insert(louezDb.productUnits)
        .values(units.map((id, index) => ({ id, productId, identifier: `B-${index + 1}` })));
      const book = async (unitId: string, dates: { start: Date; end: Date }) => {
        const id = nextId("res");
        const itemId = nextId("itm");
        // A fixture, so it may start confirmed.
        await db.insert(louezDb.reservations).values({
          id,
          storeId,
          customerId,
          number: id,
          status: "confirmed",
          startDate: dates.start,
          endDate: dates.end,
          subtotalAmount: "20.00",
          depositAmount: "0.00",
          totalAmount: "20.00",
          source: "manual",
        });
        await db.insert(louezDb.reservationItems).values({
          id: itemId,
          reservationId: id,
          productId,
          quantity: 1,
          unitPrice: "10.00",
          depositPerUnit: "0.00",
          totalPrice: "20.00",
          productSnapshot: { name: "Bike", description: null, images: [] },
        });
        await db.insert(louezDb.reservationItemUnits).values({
          id: nextId("asg"),
          reservationItemId: itemId,
          productUnitId: unitId,
          identifierSnapshot: unitId,
        });
        return { id, itemId };
      };
      return { ...(await book(units[0], window)), productId, units, book };
    }

    async function heldUnits(itemId: string) {
      const rows = await louezDb.db
        .select({ unitId: louezDb.reservationItemUnits.productUnitId })
        .from(louezDb.reservationItemUnits)
        .where(eq(louezDb.reservationItemUnits.reservationItemId, itemId));
      return rows.map((row) => row.unitId);
    }

    test("the stock of a period counts what is booked in it, and reads the store's own products", async () => {
      const own = await reservation();
      const theirs = await reservation(OTHER_STORE);

      const { products } = await client(MEMBER).reservations.checkAvailability({
        startDate: START.toISOString(),
        endDate: END.toISOString(),
        productIds: [own.productId, theirs.productId],
      });

      assert.deepEqual(
        products.map((product) => [product.productId, product.availableQuantity]),
        [[own.productId, 2]],
      );
    });

    test("a return-date request is turned down once, in its own store only", async () => {
      const { id } = await reservation();
      const requestId = nextId("act");
      await louezDb.db.insert(louezDb.reservationActivity).values({
        id: requestId,
        reservationId: id,
        activityType: "modified",
        metadata: {
          kind: "return_date_request",
          status: "pending",
          originalStartDate: START.toISOString(),
          originalEndDate: END.toISOString(),
          requestedEndDate: "2030-06-05T09:00:00.000Z",
          reason: "A longer trip",
        },
      });
      const theirs = await reservation(OTHER_STORE);
      const { reservations } = client(MEMBER);

      const foreign = reservations.rejectReturnDateChange({ reservationId: theirs.id, requestId });
      assert.equal((await refusal(foreign)).code, "RESERVATION_NOT_FOUND");
      assert.equal(events.length, 0);

      await reservations.rejectReturnDateChange({ reservationId: id, requestId });
      const [row] = await louezDb.db
        .select({ metadata: louezDb.reservationActivity.metadata })
        .from(louezDb.reservationActivity)
        .where(eq(louezDb.reservationActivity.id, requestId));
      assert.equal(row?.metadata?.status, "rejected");
      assert.deepEqual(
        events.map((event) => event.type),
        ["reservation.dateChangeRejected"],
      );

      const again = reservations.rejectReturnDateChange({ reservationId: id, requestId });
      assert.equal((await refusal(again)).code, "DATE_CHANGE_REQUEST_NOT_PENDING");
    });

    test("a line moves to a free unit, and its history says from which", async () => {
      const { id, itemId, productId, units } = await reservation();

      await client(MEMBER).reservations.reassignItemUnit({
        reservationItemId: itemId,
        fromUnitId: units[0],
        toUnitId: units[1],
      });

      assert.deepEqual(await heldUnits(itemId), [units[1]]);
      const [activity] = await louezDb.db
        .select({
          userId: louezDb.reservationActivity.userId,
          metadata: louezDb.reservationActivity.metadata,
        })
        .from(louezDb.reservationActivity)
        .where(eq(louezDb.reservationActivity.reservationId, id));
      assert.equal(activity?.userId, MEMBER);
      assert.deepEqual(activity?.metadata, {
        action: "unit_reassigned",
        reservationItemId: itemId,
        unitIdentifiers: { from: "B-1", to: "B-2" },
      });
      assert.deepEqual(
        events.map((event) => event.type === "reservation.unitReassigned" && event.productId),
        [productId],
      );
    });

    test("a busy unit is refused, one short of the turnover buffer only until it is overridden", async () => {
      const { itemId, units, book } = await reservation();
      const { reservations } = client(MEMBER);
      const move = (toUnitId: string, overrideTurnoverBuffer?: boolean) =>
        reservations.reassignItemUnit({
          reservationItemId: itemId,
          fromUnitId: units[0],
          toUnitId,
          overrideTurnoverBuffer,
        });

      await book(units[1], { start: START, end: END });
      const busy = await refusal(move(units[1], true));
      assert.equal(busy.i18nKey, "errors.invalidUnits");
      assert.deepEqual(busy.details, { failedUnitIds: [units[1]] });

      // Out again an hour after the line's end, under the two-hour buffer.
      await book(units[2], {
        start: new Date(END.getTime() + 3_600_000),
        end: new Date(END.getTime() + 7_200_000),
      });
      const tight = await refusal(move(units[2]));
      assert.equal(tight.code, "RESERVATION_ITEM_UNIT_BUFFER_CONFLICT");
      assert.deepEqual(tight.details, { failedUnitIds: [units[2]] });
      assert.deepEqual(await heldUnits(itemId), [units[0]]);

      await move(units[2], true);
      assert.deepEqual(await heldUnits(itemId), [units[2]]);
    });

    test("another store's line is not found, and a unit does not replace itself", async () => {
      const theirs = await reservation(OTHER_STORE);
      const { reservations } = client(OWNER);
      const move = (toUnitId: string) =>
        reservations.reassignItemUnit({
          reservationItemId: theirs.itemId,
          fromUnitId: theirs.units[0],
          toUnitId,
        });

      assert.equal((await refusal(move(theirs.units[1]))).code, "RESERVATION_ITEM_UNIT_NOT_FOUND");
      assert.equal((await refusal(move(theirs.units[0]))).i18nKey, "errors.invalidData");
      assert.deepEqual(await heldUnits(theirs.itemId), [theirs.units[0]]);
    });

    test("the customer's link signs them in on their own reservation, and is not kept", async () => {
      const { id } = await reservation();
      const theirs = await reservation(OTHER_STORE);
      const { reservations } = client(MEMBER);

      const foreign = reservations.generateAccessUrl({ reservationId: theirs.id });
      assert.equal((await refusal(foreign)).i18nKey, "errors.reservationNotFound");

      const { url } = await reservations.generateAccessUrl({ reservationId: id });
      const token = new URL(url).searchParams.get("token");
      assert.ok(url.includes(`/r/${id}?token=`));
      assert.equal(token?.length, 64);
      const [code] = await louezDb.db
        .select()
        .from(louezDb.verificationCodes)
        .where(eq(louezDb.verificationCodes.reservationId, id));
      assert.equal(code?.token, token);
      assert.equal(code?.storeId, STORE);
      const operations = await louezDb.db.select().from(louezDb.apiOperations);
      assert.ok(!JSON.stringify(operations).includes(String(token)));
    });

    test("the invoices are the app's, asked for the actor's store", async () => {
      const reservationId = nextId("res");
      const invoiceId = nextId("inv");
      const { reservations, purchaseInvoices } = client(MEMBER);

      assert.deepEqual(await reservations.generateInvoice({ reservationId }), {
        generatedCount: 2,
      });
      assert.deepEqual(await reservations.recheckInvoiceTransmission({ invoiceId }), {
        transmissionStatus: "sent",
      });
      await purchaseInvoices.acknowledge({ receivedInvoiceId: invoiceId });
      await purchaseInvoices.accept({ receivedInvoiceId: invoiceId });
      await purchaseInvoices.refuse({ receivedInvoiceId: invoiceId, reason: "  Wrong price " });
      await purchaseInvoices.refuse({ receivedInvoiceId: invoiceId, reason: " " });
      await purchaseInvoices.sync();

      const received = { storeId: STORE, receivedInvoiceId: invoiceId };
      assert.deepEqual(asked, [
        { port: "invoices.generate", input: { storeId: STORE, reservationId } },
        { port: "invoices.recheck", input: { storeId: STORE, invoiceId } },
        { port: "purchaseInvoices.acknowledge", input: received },
        { port: "purchaseInvoices.accept", input: received },
        { port: "purchaseInvoices.refuse", input: { ...received, reason: "Wrong price" } },
        { port: "purchaseInvoices.refuse", input: { ...received, reason: undefined } },
        { port: "purchaseInvoices.sync", input: undefined },
      ]);
    });

    test("the calendar feed's token is made by who manages the settings, then read by all", async () => {
      const member = client(MEMBER).integrations;
      const owner = client(OWNER).integrations;

      assert.equal((await refusal(member.getIcsToken())).i18nKey, "errors.permissionDenied");
      assert.equal((await refusal(member.getCalendarSyncState())).code, "PERMISSION_DENIED");

      const state = await owner.getCalendarSyncState();
      assert.equal(state.token.length, 32);
      assert.equal(state.googleConnected, false);
      assert.deepEqual(await member.getIcsToken(), { token: state.token });

      assert.equal((await refusal(member.regenerateIcsToken())).code, "PERMISSION_DENIED");
      const { token } = await owner.regenerateIcsToken();
      assert.notEqual(token, state.token);
      assert.deepEqual(await member.getIcsToken(), { token });
    });

    test("an integration is asked for by who manages the settings, in their name", async () => {
      const input = { tool: " Pennylane ", usage: "Exports" };
      const refused = client(MEMBER).integrations.request(input);
      assert.equal((await refusal(refused)).i18nKey, "errors.permissionDenied");
      assert.deepEqual(asked, []);

      await client(OWNER).integrations.request(input);
      assert.deepEqual(asked, [
        {
          port: "integrationRequests.send",
          input: {
            tool: "Pennylane",
            usage: "Exports",
            store: { id: STORE, name: "ra-store", slug: "ra-store" },
            requesterEmail: `${OWNER}@ra.test`,
          },
        },
      ]);
    });

    test("SMS credits open Stripe's page for who manages settings, but not inside the Louez app nor on a demo store", async () => {
      const input = { quantity: 100, locale: "fr" };
      const member = await refusal(client(MEMBER).sms.createTopupCheckout(input));
      assert.equal(member.code, "PERMISSION_DENIED");
      assert.deepEqual(await client(OWNER).sms.createTopupCheckout(input), {
        url: "https://pay.test/1",
      });
      assert.deepEqual(asked, [
        { port: "smsTopup.createCheckout", input: { storeId: STORE, ...input } },
      ]);
      asked.length = 0;

      const inApp = client(OWNER, { "user-agent": "LouezApp/1.0.0 (ios; protocol 1)" });
      const refused = await refusal(inApp.sms.createTopupCheckout(input));
      assert.equal(refused.code, "NATIVE_APP_PURCHASE_REFUSED");

      const demo = (demoVertical: string | null) =>
        louezDb.db.update(louezDb.stores).set({ demoVertical }).where(eq(louezDb.stores.id, STORE));
      await demo("bike");
      try {
        const { sms, integrations } = client(OWNER);
        assert.equal((await refusal(sms.createTopupCheckout(input))).code, "DEMO_STORE_REFUSED");
        const request = integrations.request({ tool: "Pennylane" });
        assert.equal((await refusal(request)).code, "DEMO_STORE_REFUSED");
      } finally {
        await demo(null);
      }
      assert.deepEqual(asked, []);
    });

    test("a customer is deleted by who may delete, not by any member", async () => {
      const added = { customerType: "individual", firstName: "Ada", lastName: "Test" } as const;
      const { customers } = client(MEMBER);
      const { customerId } = await customers.create({ ...added, email: "delete@ra.test" });
      assert.equal((await refusal(customers.delete({ customerId }))).code, "PERMISSION_DENIED");
      assert.deepEqual(await client(OWNER).customers.delete({ customerId }), { ok: true });
    });
  },
);

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";

import { createMemoryStorage } from "../../platform/memory-storage";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "reservation-sorts-test-secret";
process.env.NODE_ENV = "test";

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
          return id ? { user: { id, email: `${id}@ls.test` } } : null;
        },
      },
    },
  },
});

// The reservation list's sorts, on the database: every sort both ways, read
// by pages and by cursor, and where a rental's payment stands as the list
// sorts it and shows it.

const OWNER = "ls_owner_user_000001";
const STORE = "ls_store_a_000000001";

const SORTS = [
  "number",
  "customer",
  "status",
  "startDate",
  "endDate",
  "amount",
  "paymentStatus",
] as const;
type Sort = (typeof SORTS)[number];

const STATUS_ORDER = [
  "pending",
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
  "rejected",
  "quote",
  "declined",
] as const;
type Status = (typeof STATUS_ORDER)[number];

/** Where a rental's payment stands, as the list orders it: none, then paid, partial, unpaid. */
const PAYMENT_RANK = { none: 0, paid: 1, partial: 2, unpaid: 3 } as const;

/** Every fixture's number starts so: one search reads them all, closed ones included. */
const PREFIX = "LS-";

type Payment = {
  type?: "rental" | "deposit";
  amount: string;
  method?: "cash" | "card" | "stripe";
  status?: "completed" | "pending";
  currency?: string;
  /** The payment of the same reservation this one gives back (its index). */
  refundOf?: number;
  /** A Stripe refund row, its charge already netted. */
  stripeRefund?: boolean;
};

type Fixture = {
  key: string;
  status: Status;
  customer: "ada" | "elise" | "eliseAccent" | "zoe";
  total: string;
  start: string;
  end: string;
  currency?: string;
  payments?: Payment[];
  /** What the list says of its rental's payment. */
  expected: keyof typeof PAYMENT_RANK;
};

// One start for most of them, and some totals shared: the id breaks the ties.
const SAME_START = "2030-06-01T09:00:00Z";
const FIXTURES: Fixture[] = [
  {
    key: "unpaid",
    status: "confirmed",
    customer: "ada",
    total: "100.00",
    start: SAME_START,
    end: "2030-06-03T09:00:00Z",
    expected: "unpaid",
  },
  {
    key: "partial",
    status: "confirmed",
    customer: "zoe",
    total: "100.00",
    start: SAME_START,
    end: "2030-06-04T09:00:00Z",
    payments: [{ amount: "40.00" }],
    expected: "partial",
  },
  {
    key: "paid",
    status: "ongoing",
    customer: "elise",
    total: "100.00",
    start: "2030-05-20T09:00:00Z",
    end: "2030-06-02T09:00:00Z",
    payments: [{ amount: "100.00", method: "card" }],
    expected: "paid",
  },
  // The deposit is never the rental's payment.
  {
    key: "paidWithDeposit",
    status: "confirmed",
    customer: "eliseAccent",
    total: "100.00",
    start: SAME_START,
    end: "2030-06-03T09:00:00Z",
    payments: [{ amount: "100.00" }, { type: "deposit", amount: "300.00" }],
    expected: "paid",
  },
  {
    key: "depositOnly",
    status: "confirmed",
    customer: "ada",
    total: "250.00",
    start: SAME_START,
    end: "2030-06-03T09:00:00Z",
    payments: [{ type: "deposit", amount: "300.00" }],
    expected: "unpaid",
  },
  // A refund linked to the rental's payment gives it back.
  {
    key: "partlyRefunded",
    status: "completed",
    customer: "zoe",
    total: "100.00",
    start: "2030-04-01T09:00:00Z",
    end: "2030-04-02T09:00:00Z",
    payments: [{ amount: "100.00" }, { amount: "30.00", refundOf: 0 }],
    expected: "partial",
  },
  {
    key: "fullyRefunded",
    status: "completed",
    customer: "ada",
    total: "60.00",
    start: "2030-04-01T09:00:00Z",
    end: "2030-04-05T09:00:00Z",
    payments: [{ amount: "60.00" }, { amount: "60.00", refundOf: 0 }],
    expected: "unpaid",
  },
  // A Stripe refund row counts for nothing: its charge is already the net amount.
  {
    key: "stripeRefund",
    status: "confirmed",
    customer: "elise",
    total: "100.00",
    start: "2030-07-01T09:00:00Z",
    end: "2030-07-02T09:00:00Z",
    payments: [
      { amount: "70.00", method: "stripe", currency: "EUR" },
      { amount: "30.00", method: "stripe", stripeRefund: true },
    ],
    expected: "partial",
  },
  // A Stripe payment in another currency pays nothing of this rental.
  {
    key: "otherCurrency",
    status: "confirmed",
    customer: "zoe",
    total: "100.00",
    start: "2030-07-01T09:00:00Z",
    end: "2030-07-03T09:00:00Z",
    payments: [{ amount: "100.00", method: "stripe", currency: "USD" }],
    expected: "unpaid",
  },
  // A payment not landed yet pays nothing.
  {
    key: "pendingPayment",
    status: "confirmed",
    customer: "ada",
    total: "80.00",
    start: "2030-07-01T09:00:00Z",
    end: "2030-07-02T09:00:00Z",
    payments: [{ amount: "80.00", status: "pending" }],
    expected: "unpaid",
  },
  // A request shows its payment; a yen rental's leftover below a yen is paid.
  {
    key: "request",
    status: "pending",
    customer: "elise",
    total: "100.00",
    start: "2030-08-01T09:00:00Z",
    end: "2030-08-02T09:00:00Z",
    payments: [{ amount: "100.00" }],
    expected: "paid",
  },
  {
    key: "yen",
    status: "confirmed",
    customer: "zoe",
    total: "1000.60",
    currency: "JPY",
    start: "2030-08-01T09:00:00Z",
    end: "2030-08-03T09:00:00Z",
    payments: [{ amount: "1000.00" }],
    expected: "paid",
  },
  // A quote and a closed reservation show none, whatever was paid.
  {
    key: "quote",
    status: "quote",
    customer: "ada",
    total: "100.00",
    start: "2030-09-01T09:00:00Z",
    end: "2030-09-02T09:00:00Z",
    expected: "none",
  },
  {
    key: "cancelled",
    status: "cancelled",
    customer: "elise",
    total: "100.00",
    start: "2030-09-01T09:00:00Z",
    end: "2030-09-02T09:00:00Z",
    payments: [{ amount: "100.00" }],
    expected: "none",
  },
  {
    key: "declined",
    status: "declined",
    customer: "zoe",
    total: "40.00",
    start: SAME_START,
    end: "2030-06-02T09:00:00Z",
    expected: "none",
  },
];

const CUSTOMERS = {
  ada: { id: "ls_customer_ada_0001", firstName: "Ada", lastName: "Lovelace" },
  elise: { id: "ls_customer_elise_01", firstName: "Elise", lastName: "Martin" },
  // The same name, read as the database reads it, accents and case aside.
  eliseAccent: { id: "ls_customer_elise_02", firstName: "élise", lastName: "Martin" },
  zoe: { id: "ls_customer_zoe_0001", firstName: "Zoé", lastName: "Zola" },
} as const;

describe("reservation list sorts (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let apiKeys: typeof import("../../services/api-keys");
  let router: typeof import("./reservations").dashboardReservationsRouter;
  const ids = new Map<string, string>();

  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    storage: createMemoryStorage(),
    urls: createTestUrls(),
    afterCommit: () => {},
    runReservationEffects: async () => {},
    insurance: { createContract: async () => null, cancelContract: async () => {} },
    newStores: createTestNewStores(),
    dispatchEffects: () => {},
    emailConfigured: () => true,
    smsConfigured: () => true,
  };

  before(async () => {
    database = await createTestDatabase("api_reservation_sorts");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    apiKeys = await import("../../services/api-keys");
    ({ dashboardReservationsRouter: router } = await import("./reservations"));

    await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@ls.test" });
    await louezDb.db.insert(louezDb.stores).values({
      id: STORE,
      userId: OWNER,
      name: "Sorts store",
      slug: "ls-sorts-store",
      settings: {
        reservationMode: "request",
        advanceNoticeMinutes: 0,
        currency: "EUR",
        timezone: "Europe/Paris",
      },
    });
    await louezDb.db.insert(louezDb.storeMembers).values({
      storeId: STORE,
      userId: OWNER,
      role: "owner",
    });
    await louezDb.db.insert(louezDb.customers).values(
      Object.values(CUSTOMERS).map((customer) => ({
        ...customer,
        storeId: STORE,
        email: `${customer.id}@ls.test`,
      })),
    );

    for (const [index, fixture] of FIXTURES.entries()) {
      const id = `ls_res_${String(index).padStart(14, "0")}`;
      ids.set(fixture.key, id);
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMERS[fixture.customer].id,
        // Numbered out of their insertion order.
        number: `${PREFIX}${String((index * 7) % FIXTURES.length).padStart(3, "0")}`,
        status: fixture.status,
        startDate: new Date(fixture.start),
        endDate: new Date(fixture.end),
        subtotalAmount: fixture.total,
        depositAmount: "300.00",
        totalAmount: fixture.total,
        currency: fixture.currency ?? null,
        source: "online",
      });
      const paymentIds: string[] = [];
      for (const [position, payment] of (fixture.payments ?? []).entries()) {
        const paymentId = `ls_pay_${String(index).padStart(2, "0")}_${String(position).padStart(11, "0")}`;
        paymentIds.push(paymentId);
        await louezDb.db.insert(louezDb.payments).values({
          id: paymentId,
          reservationId: id,
          amount: payment.amount,
          type: payment.type ?? "rental",
          method: payment.method ?? "cash",
          status: payment.status ?? "completed",
          currency: payment.currency ?? fixture.currency ?? "EUR",
          refundOfPaymentId:
            payment.refundOf === undefined ? null : (paymentIds[payment.refundOf] ?? null),
          stripeRefundId: payment.stripeRefund ? `re_${paymentId}` : null,
          stripePaymentIntentId:
            payment.method === "stripe" && !payment.stripeRefund ? `pi_${paymentId}` : null,
        });
      }
    }
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  // --- Callers --------------------------------------------------------------

  function session(): BaseContext {
    return {
      headers: new Headers({
        [SESSION_HEADER]: OWNER,
        cookie: `louez_active_store=${STORE}`,
      }),
      transport: "rpc",
      ports,
      receipt: {},
    };
  }

  type Permissions = Parameters<typeof apiKeys.createApiKey>[0]["permissions"];
  const readEverything: Permissions = {
    reservations: "read",
    products: "read",
    customers: "read",
    categories: "read",
    payments: "read",
    analytics: "read",
    settings: "read",
  };

  async function apiKey(permissions: Permissions): Promise<BaseContext> {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Sorts agent",
      permissions,
    });
    return {
      headers: new Headers({ authorization: `Bearer ${created.key}` }),
      transport: "openapi",
      ports,
      receipt: {},
    };
  }

  type Client = RouterClient<typeof router>;
  type ListInput = Parameters<Client["list"]>[0];

  function list(input: ListInput, context: BaseContext = session()) {
    const client = orpc.createRouterClient(router, {
      context,
      path: ["dashboard", "reservations"],
    }) as Client;
    return client.list(input);
  }

  async function rejects(promise: Promise<unknown>, code: string) {
    let caught: unknown;
    try {
      await promise;
    } catch (error) {
      caught = error;
    }
    assert.ok(caught, `expected ${code}, the call succeeded`);
    const { data, code: httpCode } = caught as { code?: string; data?: { code?: string } };
    assert.equal(data?.code ?? httpCode, code, String(caught));
  }

  type Item = Awaited<ReturnType<typeof list>>["items"][number];

  /** The whole list for a sort, read one way: by cursor, two rows at a time. */
  async function byCursor(sort: Sort, sortDirection: "asc" | "desc", context = session()) {
    const items: Item[] = [];
    let cursor: string | undefined;
    for (let calls = 0; calls < FIXTURES.length; calls++) {
      const page = await list({ search: PREFIX, sort, sortDirection, limit: 2, cursor }, context);
      items.push(...page.items);
      cursor = page.nextCursor ?? undefined;
      if (!cursor) break;
    }
    return items;
  }

  /** The same list, read by numbered pages. */
  async function byPages(sort: Sort, sortDirection: "asc" | "desc") {
    const items: Item[] = [];
    for (let page = 1; page <= FIXTURES.length; page++) {
      const read = await list({ search: PREFIX, sort, sortDirection, limit: 2, page });
      items.push(...read.items);
      if (read.items.length < 2) break;
    }
    return items;
  }

  const names = new Intl.Collator("en", { sensitivity: "base" });
  const rankOf = (item: Item) => PAYMENT_RANK[item.paymentStatus ?? "none"];

  /** How two neighbours of the list compare by the sort: below zero, the first comes first ascending. */
  function compare(sort: Sort, a: Item, b: Item): number {
    switch (sort) {
      case "number":
        return a.number < b.number ? -1 : a.number > b.number ? 1 : 0;
      case "customer":
        return names.compare(
          `${a.customer?.firstName} ${a.customer?.lastName}`,
          `${b.customer?.firstName} ${b.customer?.lastName}`,
        );
      case "status":
        return (
          STATUS_ORDER.indexOf(a.status ?? "pending") - STATUS_ORDER.indexOf(b.status ?? "pending")
        );
      case "startDate":
        return new Date(a.startDate).getTime() - new Date(b.startDate).getTime();
      case "endDate":
        return new Date(a.endDate).getTime() - new Date(b.endDate).getTime();
      case "amount":
        return Number(a.totalAmount) - Number(b.totalAmount);
      case "paymentStatus":
        return rankOf(a) - rankOf(b);
    }
  }

  // --- Sorts ----------------------------------------------------------------

  test("each sort, both ways: pages and cursor read every row once, in order, ties by id", async () => {
    for (const sort of SORTS) {
      for (const direction of ["asc", "desc"] as const) {
        const label = `${sort} ${direction}`;
        const walked = await byCursor(sort, direction);
        const paged = await byPages(sort, direction);
        const walkedIds = walked.map((item) => item.id);
        assert.equal(walkedIds.length, FIXTURES.length, `${label}: every row`);
        assert.equal(new Set(walkedIds).size, FIXTURES.length, `${label}: none twice`);
        assert.deepEqual(
          paged.map((item) => item.id),
          walkedIds,
          `${label}: pages read the cursor's order`,
        );
        const sign = direction === "asc" ? 1 : -1;
        for (let index = 1; index < walked.length; index++) {
          const [previous, current] = [walked[index - 1], walked[index]];
          assert.ok(previous && current);
          const order = sign * compare(sort, previous, current);
          assert.ok(order <= 0, `${label}: ${previous.number} before ${current.number}`);
          if (order === 0) {
            const byId = sign * (previous.id < current.id ? -1 : 1);
            assert.ok(byId < 0, `${label}: a tie goes by id (${previous.id}, ${current.id})`);
          }
        }
      }
    }
  });

  test("the start date, latest first, is the default order", async () => {
    const plain = await list({ search: PREFIX, limit: 50 });
    const explicit = await list({
      search: PREFIX,
      limit: 50,
      sort: "startDate",
      sortDirection: "desc",
    });
    assert.deepEqual(
      plain.items.map((item) => item.id),
      explicit.items.map((item) => item.id),
    );
  });

  test("the payment status: the rental's payment net of refunds, deposits left out, the sort's order", async () => {
    const all = await list({ search: PREFIX, limit: 50 });
    const byId = new Map(all.items.map((item) => [item.id, item]));
    for (const fixture of FIXTURES) {
      const item = byId.get(ids.get(fixture.key) ?? "");
      assert.ok(item, fixture.key);
      assert.equal(
        item.paymentStatus,
        fixture.expected === "none" ? null : fixture.expected,
        fixture.key,
      );
    }
    assert.equal(byId.get(ids.get("partlyRefunded") ?? "")?.rentalPaid, "70.00");
    assert.equal(byId.get(ids.get("fullyRefunded") ?? "")?.rentalPaid, "0.00");
    assert.equal(byId.get(ids.get("depositOnly") ?? "")?.rentalPaid, "0.00");

    // Latest first: the unpaid ones, the partial, the paid, then those that show none.
    const ranks = (await byCursor("paymentStatus", "desc")).map(rankOf);
    assert.deepEqual(
      ranks,
      [...ranks].sort((a, b) => b - a),
    );
    assert.equal(ranks.at(-1), PAYMENT_RANK.none);
    assert.equal(ranks[0], PAYMENT_RANK.unpaid);
  });

  // --- Rights ---------------------------------------------------------------

  test("the customer sort needs customers read; the payment status sort, nothing more", async () => {
    const noCustomers = await apiKey({ ...readEverything, customers: "none" });
    await rejects(list({ search: PREFIX, sort: "customer" }, noCustomers), "PERMISSION_DENIED");
    const others = await list({ search: PREFIX, sort: "number", limit: 50 }, noCustomers);
    assert.ok(others.items.every((item) => item.customer === null));

    const noPayments = await apiKey({ ...readEverything, payments: "none" });
    const walked = await byCursor("paymentStatus", "desc", noPayments);
    assert.deepEqual(
      walked.map((item) => item.id),
      (await byCursor("paymentStatus", "desc")).map((item) => item.id),
    );
    assert.ok(
      walked.every((item) => item.payments.length === 0),
      "no payment row shows",
    );
    assert.equal(walked.find((item) => item.id === ids.get("partial"))?.paymentStatus, "partial");
  });

  // --- Cursors --------------------------------------------------------------

  test("a cursor reads only for its own sort and direction, with a value of its sort's kind", async () => {
    const first = await list({ search: PREFIX, sort: "paymentStatus", limit: 2 });
    const cursor = first.nextCursor ?? "";
    assert.ok(cursor);
    await rejects(list({ search: PREFIX, sort: "amount", limit: 2, cursor }), "INVALID_CURSOR");
    await rejects(
      list({ search: PREFIX, sort: "paymentStatus", sortDirection: "asc", limit: 2, cursor }),
      "INVALID_CURSOR",
    );

    const forged = (value: unknown, sort: Sort = "paymentStatus") =>
      Buffer.from(JSON.stringify({ sort, direction: "desc", value, id: "x" })).toString(
        "base64url",
      );
    // The payment status, the status: a whole number. A date: a date. A name: a text.
    await rejects(
      list({ search: PREFIX, sort: "paymentStatus", limit: 2, cursor: forged("paid") }),
      "INVALID_CURSOR",
    );
    await rejects(
      list({ search: PREFIX, sort: "status", limit: 2, cursor: forged(1.5, "status") }),
      "INVALID_CURSOR",
    );
    await rejects(
      list({ search: PREFIX, sort: "endDate", limit: 2, cursor: forged("soon", "endDate") }),
      "INVALID_CURSOR",
    );
    await rejects(
      list({ search: PREFIX, sort: "customer", limit: 2, cursor: forged(3, "customer") }),
      "INVALID_CURSOR",
    );
    // Well formed, it reads on from its place.
    const after = await list({
      search: PREFIX,
      sort: "paymentStatus",
      limit: 50,
      cursor: forged(PAYMENT_RANK.paid),
    });
    assert.ok(after.items.every((item) => rankOf(item) <= PAYMENT_RANK.paid));
  });

  test("the longest names a customer takes give cursors the next page reads, both ways", async () => {
    const { RESERVATION_CURSOR_MAX } = await import("../../contracts/reservations");
    const { is } = await import("drizzle-orm");
    const { MySqlVarChar } = await import("drizzle-orm/mysql-core");
    /** A text column's length in characters, as the schema declares it. */
    const declaredLength = (column: unknown): number => {
      assert.ok(is(column, MySqlVarChar) && column.length !== undefined, "a text column");
      return column.length;
    };
    const firstLength = declaredLength(louezDb.customers.firstName);
    const lastLength = declaredLength(louezDb.customers.lastName);
    const idLength = declaredLength(louezDb.reservations.id);

    // The longest cursor there can be: the longest sort, a name and an id as
    // long as the schema takes them, in the character JSON writes longest.
    const [longestSort] = [...SORTS].sort((a, b) => b.length - a.length);
    const widest = "\u001f";
    const worst = Buffer.from(
      JSON.stringify({
        sort: longestSort,
        direction: "desc",
        value: widest.repeat(firstLength + 1 + lastLength),
        id: widest.repeat(idLength),
      }),
    ).toString("base64url");
    assert.ok(
      worst.length <= RESERVATION_CURSOR_MAX,
      `${worst.length} > ${RESERVATION_CURSOR_MAX}`,
    );

    // Names as long as the schema takes them: in that character, or in
    // quotes, backslashes and multibyte letters. Their first letter orders them.
    const LONG = "LN-";
    const fill = (lead: string, pattern: string, length: number) =>
      (lead + pattern.repeat(length)).slice(0, length);
    const reservationIds: string[] = [];
    for (const [index, lead] of ["A", "B", "C", "D"].entries()) {
      const pattern = index % 2 === 0 ? widest : '"\\日é\u0001';
      const customerId = `ln_customer_${lead}`.padEnd(idLength, "0");
      const reservationId = `ln_res_${lead}`.padEnd(idLength, "0");
      reservationIds.push(reservationId);
      await louezDb.db.insert(louezDb.customers).values({
        id: customerId,
        storeId: STORE,
        email: `${lead.toLowerCase()}@ln.test`,
        firstName: fill(lead, pattern, firstLength),
        lastName: fill(lead, pattern, lastLength),
      });
      await louezDb.db.insert(louezDb.reservations).values({
        id: reservationId,
        storeId: STORE,
        customerId,
        number: `${LONG}${index}`,
        status: "confirmed",
        startDate: new Date(SAME_START),
        endDate: new Date("2030-06-02T09:00:00Z"),
        subtotalAmount: "10.00",
        depositAmount: "0.00",
        totalAmount: "10.00",
        source: "online",
      });
    }

    const walk = async (sortDirection: "asc" | "desc") => {
      const ids: string[] = [];
      const cursors: string[] = [];
      let cursor: string | undefined;
      for (let calls = 0; calls <= reservationIds.length; calls++) {
        const page = await list({
          search: LONG,
          sort: "customer",
          sortDirection,
          limit: 1,
          cursor,
        });
        ids.push(...page.items.map((item) => item.id));
        cursor = page.nextCursor ?? undefined;
        if (!cursor) break;
        cursors.push(cursor);
      }
      return { ids, cursors };
    };
    const ascending = await walk("asc");
    const descending = await walk("desc");
    assert.deepEqual(ascending.ids, reservationIds);
    assert.deepEqual(descending.ids, [...reservationIds].reverse());
    const lengths = [...ascending.cursors, ...descending.cursors].map((cursor) => cursor.length);
    assert.equal(lengths.length, 2 * (reservationIds.length - 1));
    // Each holds a name of 511 characters, none fits in 512: the next page read them all.
    assert.ok(Math.min(...lengths) > 512, `the shortest cursor is ${Math.min(...lengths)}`);
    assert.ok(lengths.every((length) => length <= RESERVATION_CURSOR_MAX));
  });
});

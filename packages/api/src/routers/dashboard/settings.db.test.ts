import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import {
  createTestDatabase,
  raceOnLockedRow,
  skipWithoutTestDatabase,
  waitForLockWaits,
  type TestDatabase,
} from "@louez/db/testing";

import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";
import type { ApiEvent } from "../../platform/ports";

import { createMemoryStorage } from "../../platform/memory-storage";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls, TEST_APP_URL } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "settings-test-secret";
process.env.NODE_ENV = "test";
// Billing marks are written only with the billing service on.
process.env.LOUEZ_BILLING = "cloud";
process.env.BILLING_SERVICE_URL = "http://localhost:3100";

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
          return id ? { user: { id, email: `${id}@st.test` } } : null;
        },
      },
    },
  },
});

// The settings procedures end to end, through `call()`: the dashboard's
// session and an agent's API key, on the database.

const OWNER = "st_owner_user_000001";
const MEMBER = "st_member_user_00001";
const STORE = "st_store_a_000000001";
const OTHER_STORE = "st_store_b_000000001";
const SETTINGS = {
  reservationMode: "request",
  minRentalMinutes: 60,
  maxRentalMinutes: null,
  advanceNoticeMinutes: 0,
  turnoverBufferMinutes: 0,
  currency: "EUR",
  country: "FR",
  timezone: "Europe/Paris",
  // A section none of these procedures owns: every write keeps it.
  inspection: {
    enabled: true,
    mode: "optional",
    requireCustomerSignature: false,
    autoGeneratePdf: true,
    maxPhotosPerItem: 10,
  },
} as const;
const EXCLUSIVE_20 = { enabled: true, defaultRate: 20, displayMode: "exclusive" as const };

describe("settings procedures (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let orm: typeof import("drizzle-orm");
  let apiKeys: typeof import("../../services/api-keys");
  let router: typeof import("./settings").dashboardSettingsRouter;

  const events: ApiEvent[] = [];
  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    runReservationEffects: async () => {},
    insurance: { createContract: async () => null, cancelContract: async () => {} },
    newStores: createTestNewStores(),
    dispatchEffects: () => {},
    storage: createMemoryStorage(),
    urls: createTestUrls(),
    afterCommit: (event: ApiEvent) => {
      events.push(event);
    },
  };

  before(async () => {
    database = await createTestDatabase("api_settings");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    orm = await import("drizzle-orm");
    apiKeys = await import("../../services/api-keys");
    ({ dashboardSettingsRouter: router } = await import("./settings"));

    await louezDb.db.insert(louezDb.users).values([
      { id: OWNER, email: "owner@st.test" },
      { id: MEMBER, email: "member@st.test" },
    ]);
    await louezDb.db.insert(louezDb.storeMembers).values([
      { storeId: STORE, userId: OWNER, role: "owner" },
      { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
      { storeId: STORE, userId: MEMBER, role: "member" },
    ]);
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  beforeEach(async () => {
    events.length = 0;
    const { db } = louezDb;
    await db.delete(louezDb.billingSyncQueue);
    await db.delete(louezDb.storeLocations);
    await db.delete(louezDb.reservations);
    await db.delete(louezDb.stores);
    await db.insert(louezDb.stores).values([
      {
        id: STORE,
        userId: OWNER,
        name: "Brest Surf",
        slug: "st-brest-surf",
        settings: SETTINGS,
        latitude: "48.3904000",
        longitude: "-4.4861000",
      },
      { id: OTHER_STORE, userId: OWNER, name: "Other", slug: "st-other", settings: SETTINGS },
    ]);
  });

  // --- Callers --------------------------------------------------------------

  function session(userId = OWNER, store = STORE) {
    return {
      headers: new Headers({ [SESSION_HEADER]: userId, cookie: `louez_active_store=${store}` }),
      transport: "rpc" as const,
      ports,
      receipt: {},
    };
  }

  type Permissions = Parameters<typeof apiKeys.createApiKey>[0]["permissions"];
  const settingsWrite: Permissions = {
    reservations: "read",
    products: "read",
    customers: "read",
    categories: "read",
    payments: "read",
    analytics: "read",
    settings: "write",
  };

  async function apiKey(
    options: { permissions?: Permissions; storeId?: string; userId?: string } = {},
  ) {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: options.storeId ?? STORE,
      userId: options.userId ?? OWNER,
      name: "Settings agent",
      permissions: options.permissions ?? settingsWrite,
    });
    return (extra: Record<string, string> = {}) => ({
      headers: new Headers({ authorization: `Bearer ${created.key}`, ...extra }),
      transport: "openapi" as const,
      ports,
      receipt: {} as { operationId?: string; replayed?: boolean },
    });
  }

  type Router = typeof router;
  type Client = RouterClient<Router>;

  function run<K extends keyof Router>(
    name: K,
    input: Parameters<Client[K]>[0],
    context: BaseContext,
  ): ReturnType<Client[K]> {
    const client = orpc.createRouterClient(router, {
      context,
      path: ["dashboard", "settings"],
    }) as Client;
    const call = client[name] as (input: Parameters<Client[K]>[0]) => ReturnType<Client[K]>;
    return call(input);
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
    return caught as { data: { code: string; details?: Record<string, unknown> } };
  }

  const tokenOf = (refusal: { data: { details?: Record<string, unknown> } }) =>
    (refusal.data.details as { confirmationToken: string }).confirmationToken;

  async function storedSettings(storeId = STORE) {
    const [row] = await louezDb.db
      .select({ settings: louezDb.stores.settings })
      .from(louezDb.stores)
      .where(orm.eq(louezDb.stores.id, storeId));
    return row?.settings;
  }

  async function marks() {
    const { billingSyncQueue: queue, db } = louezDb;
    const rows = await db.select({ type: queue.aggregateType, id: queue.aggregateId }).from(queue);
    return rows.sort((a, b) => `${a.type}${a.id}`.localeCompare(`${b.type}${b.id}`));
  }

  async function reservation(id: string, storeId = STORE) {
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId,
      customerId: "customer",
      number: id,
      status: "completed",
      startDate: new Date("2026-06-01T09:00:00Z"),
      endDate: new Date("2026-06-02T09:00:00Z"),
      subtotalAmount: "100.00",
      depositAmount: "0.00",
      totalAmount: "100.00",
    });
  }

  // --- Read -----------------------------------------------------------------

  test("settings.get shows every section, with links, for a session and a key", async () => {
    const fromSession = await run("get", {}, session());
    assert.equal(fromSession.store.name, "Brest Surf");
    assert.equal(fromSession.store.latitude, 48.3904);
    assert.equal(fromSession.store.online, false);
    assert.equal(fromSession.company.currency, "EUR");
    assert.equal(fromSession.reservationRules.reservationMode, "request");
    assert.equal(fromSession.reservationRules.pendingBlocksAvailability, true);
    // A store that never saved hours takes bookings at any time.
    assert.equal(fromSession.businessHours.enabled, false);
    assert.equal(fromSession.businessHours.schedule.monday.isOpen, true);
    assert.equal(fromSession.delivery.pricePerKm, "1.50");
    assert.equal(fromSession.taxes.enabled, false);
    assert.deepEqual(fromSession.locations, []);
    assert.equal(fromSession.storefront.allowSearchIndexing, true);
    assert.deepEqual(fromSession.links, {
      dashboard: `${TEST_APP_URL}/dashboard/settings/company?store=${STORE}`,
    });

    const key = await apiKey({ permissions: { ...settingsWrite, settings: "read" } });
    const fromKey = await run("get", {}, key());
    assert.deepEqual(fromKey, fromSession);

    // A store hidden from search engines says so.
    await louezDb.db
      .update(louezDb.stores)
      .set({ allowSearchIndexing: false })
      .where(orm.eq(louezDb.stores.id, STORE));
    assert.equal((await run("get", {}, key())).storefront.allowSearchIndexing, false);
  });

  test("a key reads and writes its own store only", async () => {
    const other = await apiKey({ storeId: OTHER_STORE });
    assert.equal((await run("get", {}, other())).store.id, OTHER_STORE);
    await run("updateStoreInfo", { name: "Only B" }, other());
    const [a, b] = await Promise.all([
      run("get", {}, session()),
      run("get", {}, session(OWNER, OTHER_STORE)),
    ]);
    assert.equal(a.store.name, "Brest Surf");
    assert.equal(b.store.name, "Only B");
  });

  test("a member and a read-only key may read but not write", async () => {
    assert.equal((await run("get", {}, session(MEMBER))).store.id, STORE);
    await rejects(run("updateStoreInfo", { name: "No" }, session(MEMBER)), "PERMISSION_DENIED");
    const reader = await apiKey({ permissions: { ...settingsWrite, settings: "read" } });
    await rejects(run("updateTaxes", { enabled: true }, reader()), "PERMISSION_DENIED");
    const none = await apiKey({ permissions: { ...settingsWrite, settings: "none" } });
    await rejects(run("get", {}, none()), "PERMISSION_DENIED");
    // A member's key cannot do more than the member.
    const memberKey = await apiKey({ userId: MEMBER });
    await rejects(run("updateLegal", { cgv: "No" }, memberKey()), "PERMISSION_DENIED");
  });

  // --- Store info and legal -------------------------------------------------

  test("store info: a partial update, plain text kept as paragraphs, HTML sanitised", async () => {
    const key = await apiKey();
    const updated = await run(
      "updateStoreInfo",
      {
        description: "Surfboards for every level.\n\nOpen all year & every day",
        phone: "+33 2 98 00 00 00",
      },
      key(),
    );
    assert.equal(updated.store.name, "Brest Surf");
    assert.equal(updated.store.phone, "+33 2 98 00 00 00");
    assert.equal(
      updated.store.description,
      "<p>Surfboards for every level.</p><p>Open all year &amp; every day</p>",
    );
    assert.equal(updated.links.dashboard, `${TEST_APP_URL}/online-store/identity?store=${STORE}`);

    const html = await run(
      "updateStoreInfo",
      { description: '<p onclick="x()">Hi <strong>there</strong></p><script>bad()</script>' },
      key(),
    );
    assert.doesNotMatch(html.store.description ?? "", /script|onclick/);
    assert.match(html.store.description ?? "", /<strong>there<\/strong>/);

    // Saved again as it came back, then rendered by the storefront: unchanged.
    const { sanitizeRichTextHtml } = await import("@louez/utils/sanitize-rich-text");
    const entities = await run(
      "updateStoreInfo",
      { description: "Fish & chips &amp; more" },
      key(),
    );
    assert.equal(entities.store.description, "<p>Fish &amp; chips &amp; more</p>");
    const resaved = await run(
      "updateStoreInfo",
      { description: entities.store.description },
      key(),
    );
    assert.equal(resaved.store.description, entities.store.description);
    assert.equal(sanitizeRichTextHtml(resaved.store.description ?? ""), resaved.store.description);

    const cleared = await run("updateStoreInfo", { phone: null, description: "  " }, key());
    assert.equal(cleared.store.phone, null);
    assert.equal(cleared.store.description, null);
    await rejects(run("updateStoreInfo", {}, key()), "NOTHING_TO_UPDATE");
    // Name, contact and texts are in no billing snapshot.
    assert.deepEqual(await marks(), []);
    assert.deepEqual(await storedSettings(), SETTINGS);
  });

  test("legal texts: set, cleared, footer note in the settings, other sections kept", async () => {
    const key = await apiKey();
    const legal = await run(
      "updateLegal",
      {
        cgv: "Article 1.\nThe board comes back clean.",
        includeCgvInContract: true,
        footerNote: "SIRET 123",
      },
      key(),
    );
    assert.equal(legal.legal.cgv, "<p>Article 1.<br />The board comes back clean.</p>");
    assert.equal(legal.legal.includeCgvInContract, true);
    assert.equal(legal.legal.footerNote, "SIRET 123");
    assert.equal(legal.links.dashboard, `${TEST_APP_URL}/online-store/legal?store=${STORE}`);
    assert.deepEqual(await storedSettings(), { ...SETTINGS, footerNote: "SIRET 123" });

    // settings.get shows a summary unless asked for the texts.
    const summary = (await run("get", {}, key())).legal;
    assert.deepEqual(summary.cgv, { set: true, length: legal.legal.cgv?.length ?? 0 });
    assert.equal(summary.legalNotice.set, false);
    assert.equal(summary.textsIncluded, false);
    assert.ok(summary.updatedAt instanceof Date);
    const full = (await run("get", { includeLegalTexts: true }, key())).legal;
    assert.equal(full.cgv.text, legal.legal.cgv);
    assert.equal(full.legalNotice.text, null);
    assert.equal(full.textsIncluded, true);

    // An editor left with a blank paragraph shows nothing: not set, as on the storefront.
    await louezDb.db
      .update(louezDb.stores)
      .set({ legalNotice: "<p>&nbsp;</p>" })
      .where(orm.eq(louezDb.stores.id, STORE));
    assert.equal((await run("get", {}, key())).legal.legalNotice.set, false);
    assert.equal(
      (await run("updateLegal", { legalNotice: "<p>&nbsp;</p>" }, key())).legal.legalNotice,
      null,
    );

    // A link's entities stay as written, however often the text is saved again.
    const linked = await run(
      "updateLegal",
      { cgv: '<p><a href="https://x.test/?q=&amp;amp;amp;&b=1">CGV</a></p>' },
      key(),
    );
    assert.equal(
      linked.legal.cgv,
      '<p><a href="https://x.test/?q=&amp;amp;amp;&amp;b=1" rel="noopener noreferrer">CGV</a></p>',
    );
    const linkedAgain = await run("updateLegal", { cgv: linked.legal.cgv }, key());
    assert.equal(linkedAgain.legal.cgv, linked.legal.cgv);

    // Escaping can make a text longer than what was sent: past its column, it is refused.
    const tooLong = await rejects(
      run("updateLegal", { legalNotice: "&".repeat(60_000) }, key()),
      "TEXT_TOO_LONG",
    );
    assert.equal(tooLong.data.details?.maxBytes, 65_535);

    // HTML nested deeper than any editor writes is refused, as the parser reads it.
    await rejects(
      run("updateLegal", { cgv: `<!-->${"<em>".repeat(300)}x` }, key()),
      "TEXT_TOO_DEEP",
    );
    // At the limit as sent, past it once its line break is a `<br />`: refused too.
    await rejects(
      run(
        "updateLegal",
        {
          cgv: `${"<blockquote>".repeat(256)}a\nb${"</blockquote>".repeat(256)}`,
        },
        key(),
      ),
      "TEXT_TOO_DEEP",
    );
    // A text that only looks like tags is plain text, handled in one pass.
    const started = performance.now();
    const scripts = await run("updateLegal", { legalNotice: "<script ".repeat(5_000) }, key());
    assert.ok(performance.now() - started < 1_000);
    assert.match(scripts.legal.legalNotice ?? "", /^<p>&lt;script /);

    const cleared = await run("updateLegal", { cgv: null }, key());
    assert.equal(cleared.legal.cgv, null);
    assert.equal(cleared.legal.includeCgvInContract, true);
  });

  // --- Company --------------------------------------------------------------

  test("company: a session saves at once, marks the store, and the reservations on a new currency", async () => {
    await reservation("st_res_a");
    await reservation("st_res_b", OTHER_STORE);
    const updated = await run(
      "updateCompany",
      {
        country: "CH",
        currency: "CHF",
        billingAddress: {
          sameAsStore: false,
          address: "1 rue du Port",
          city: "Genève",
          postalCode: "1201",
          country: "CH",
        },
      },
      session(),
    );
    assert.equal(updated.company.timezone, "Europe/Zurich");
    assert.equal(updated.company.billingAddress.city, "Genève");
    const settings = await storedSettings();
    assert.equal(settings?.currency, "CHF");
    assert.deepEqual(settings?.inspection, SETTINGS.inspection);
    assert.deepEqual(await marks(), [
      { type: "reservation", id: "st_res_a" },
      { type: "store", id: STORE },
    ]);
    assert.deepEqual(
      events.map((event) => event.type === "store.settingsUpdated" && event.section),
      ["company"],
    );
  });

  test("company: an agent confirms a new currency; a tampered, replayed or stale token is refused", async () => {
    const key = await apiKey();
    // A code Louez does not support is refused before any preview.
    for (const currency of ["ZZZ", "BTC", "HRK"]) {
      await rejects(run("updateCompany", { currency }, key()), "CURRENCY_NOT_SUPPORTED");
    }
    await rejects(run("updateCompany", { currency: "usd" }, key()), "BAD_REQUEST");
    const input = { currency: "USD" as const };
    const refusal = await rejects(run("updateCompany", input, key()), "CONFIRMATION_REQUIRED");
    const preview = refusal.data.details?.preview as {
      summary: string;
      details: { changes: Record<string, { from: unknown; to: unknown }> };
    };
    assert.deepEqual(preview.details.changes, { currency: { from: "EUR", to: "USD" } });
    assert.equal((await storedSettings())?.currency, "EUR");
    assert.deepEqual(await marks(), []);

    const token = tokenOf(refusal);
    await rejects(
      run("updateCompany", input, key({ "louez-confirmation": `${token}x` })),
      "CONFIRMATION_INVALID",
    );
    await rejects(
      run("updateCompany", { currency: "GBP" }, key({ "louez-confirmation": token })),
      "CONFIRMATION_INVALID",
    );
    const done = await run("updateCompany", input, key({ "louez-confirmation": token }));
    assert.equal(done.company.currency, "USD");
    // Used once.
    await rejects(
      run("updateCompany", { currency: "EUR" }, key({ "louez-confirmation": token })),
      "CONFIRMATION_INVALID",
    );

    // The state changes between the preview and the call: the token is void.
    const second = await rejects(
      run("updateCompany", { currency: "EUR" }, key()),
      "CONFIRMATION_REQUIRED",
    );
    await run("updateCompany", { currency: "CAD" }, session());
    await rejects(
      run("updateCompany", { currency: "EUR" }, key({ "louez-confirmation": tokenOf(second) })),
      "CONFIRMATION_INVALID",
    );

    // A billing address alone changes nothing customers pay: no confirmation.
    const address = await run("updateCompany", { billingAddress: { sameAsStore: true } }, key());
    assert.equal(address.company.billingAddress.sameAsStore, true);
  });

  test("company: the time zone is one of the country's or of its territories, for a session and a key", async () => {
    const reunion = await run("updateCompany", { timezone: "Indian/Reunion" }, session());
    assert.equal(reunion.company.timezone, "Indian/Reunion");
    assert.equal(reunion.company.country, "FR");
    assert.equal((await storedSettings())?.timezoneConfirmed, true);

    for (const context of [session(), (await apiKey())()]) {
      const refusal = await rejects(
        run("updateCompany", { timezone: "America/Los_Angeles" }, context),
        "TIMEZONE_NOT_IN_COUNTRY",
      );
      const details = refusal.data.details as { country: string; timezones: string[] };
      assert.equal(details.country, "FR");
      assert.ok(details.timezones.includes("Pacific/Tahiti"));
    }
    // A name no zone has, and the zone of the country the store leaves.
    await rejects(
      run("updateCompany", { timezone: "Mars/Olympus" }, session()),
      "TIMEZONE_NOT_IN_COUNTRY",
    );
    await rejects(
      run("updateCompany", { country: "US", timezone: "Europe/Paris" }, session()),
      "TIMEZONE_NOT_IN_COUNTRY",
    );
    assert.equal((await storedSettings())?.timezone, "Indian/Reunion");

    // A former name of a zone is stored under its current one.
    await run("updateCompany", { country: "VN", timezone: "Asia/Saigon" }, session());
    assert.equal((await storedSettings())?.timezone, "Asia/Ho_Chi_Minh");
  });

  test("company: a new country keeps the time zone it has too, else takes its main one, to confirm", async () => {
    await run("updateCompany", { timezone: "Indian/Reunion" }, session());
    // As a client that saves the whole form without the zone.
    await run("updateCompany", { country: "FR", currency: "EUR" }, session());
    assert.equal((await storedSettings())?.timezone, "Indian/Reunion");
    assert.equal((await storedSettings())?.timezoneConfirmed, true);

    const moved = await run("updateCompany", { country: "US" }, session());
    assert.equal(moved.company.timezone, "America/New_York");
    assert.equal(
      (await storedSettings())?.timezoneConfirmed,
      undefined,
      "nobody chose that one yet",
    );
    await run("updateCompany", { timezone: "America/New_York" }, session());
    assert.equal((await storedSettings())?.timezoneConfirmed, true, "sent back, it is chosen");
  });

  test("company: an agent confirms a new time zone, told what stays; the prices keep their zone", async () => {
    await reservation("st_res_past");
    const soon = new Date(Date.now() + 86_400_000);
    await reservation("st_res_soon");
    await louezDb.db
      .update(louezDb.reservations)
      .set({ status: "confirmed", startDate: soon, endDate: new Date(soon.getTime() + 3_600_000) })
      .where(orm.eq(louezDb.reservations.id, "st_res_soon"));
    await reservation("st_res_other", OTHER_STORE);
    const key = await apiKey();
    const input = { country: "US", timezone: "America/Los_Angeles" };

    const refusal = await rejects(run("updateCompany", input, key()), "CONFIRMATION_REQUIRED");
    const preview = refusal.data.details?.preview as {
      summary: string;
      details: { changes: Record<string, { from: unknown; to: unknown }> };
    };
    assert.deepEqual(preview.details.changes.timezone, {
      from: "Europe/Paris",
      to: "America/Los_Angeles",
    });
    assert.match(preview.summary, /Opening hours stay the same on the store's clock/);
    assert.match(preview.summary, /upcoming reservations \(1\) keep their real moment/);
    assert.match(preview.summary, /price/);
    assert.equal((await storedSettings())?.timezone, "Europe/Paris");

    await run("updateCompany", input, key({ "louez-confirmation": tokenOf(refusal) }));

    assert.equal((await storedSettings())?.timezone, "America/Los_Angeles");
    const zones = await louezDb.db
      .select({
        id: louezDb.reservations.id,
        pricingTimezone: louezDb.reservations.pricingTimezone,
        startDate: louezDb.reservations.startDate,
      })
      .from(louezDb.reservations);
    assert.deepEqual(new Map(zones.map((row) => [row.id, row.pricingTimezone])), new Map([
      ["st_res_past", "Europe/Paris"],
      ["st_res_soon", "Europe/Paris"],
      ["st_res_other", null],
    ]));
    assert.equal(
      zones.find((row) => row.id === "st_res_past")?.startDate.toISOString(),
      "2026-06-01T09:00:00.000Z",
      "its moment does not move",
    );
    // The store alone is marked: no reservation's money moved.
    assert.deepEqual(await marks(), [{ type: "store", id: STORE }]);
  });

  test("company: a store with no country says which with its time zone", async () => {
    const { country: _country, ...settings } = SETTINGS;
    await louezDb.db
      .update(louezDb.stores)
      .set({ settings })
      .where(orm.eq(louezDb.stores.id, STORE));
    await rejects(run("updateCompany", { timezone: "Europe/Paris" }, session()), "SETTINGS_INVALID");
    const saved = await run(
      "updateCompany",
      { country: "FR", timezone: "Indian/Mayotte" },
      session(),
    );
    assert.equal(saved.company.timezone, "Indian/Mayotte");
  });

  test("company: a store set up in a currency Louez no longer takes keeps it while it saves the rest", async () => {
    await louezDb.db
      .update(louezDb.stores)
      .set({ settings: { ...SETTINGS, currency: "HRK", country: "HR" } })
      .where(orm.eq(louezDb.stores.id, STORE));
    const key = await apiKey();
    // Sent back unchanged with a new address: no preview, no change of currency.
    const saved = await run(
      "updateCompany",
      {
        currency: "HRK",
        billingAddress: {
          sameAsStore: false,
          address: "Ilica 1",
          city: "Zagreb",
          postalCode: "10000",
          country: "HR",
        },
      },
      key(),
    );
    assert.equal(saved.company.currency, "HRK");
    assert.equal(saved.company.billingAddress.city, "Zagreb");
    // Leaving it is a change customers see: confirmed as usual.
    const refusal = await rejects(
      run("updateCompany", { currency: "EUR" }, key()),
      "CONFIRMATION_REQUIRED",
    );
    await run(
      "updateCompany",
      { currency: "EUR" },
      key({ "louez-confirmation": tokenOf(refusal) }),
    );
    assert.equal((await storedSettings())?.currency, "EUR");
    // And once left, it cannot be chosen again.
    await rejects(run("updateCompany", { currency: "HRK" }, session()), "CURRENCY_NOT_SUPPORTED");
  });

  test("company: a self-hosted store may be in any country; Louez Cloud keeps its list, and what a store has", async () => {
    const billing = process.env.LOUEZ_BILLING;
    const elsewhere = { country: "TN", currency: "TND" } as const;
    try {
      delete process.env.LOUEZ_BILLING;
      const saved = await run("updateCompany", elsewhere, session());
      assert.equal(saved.company.country, "TN");
      assert.equal(saved.company.currency, "TND");
      assert.equal((await storedSettings())?.timezone, "Africa/Tunis");
      // No country at all.
      await rejects(run("updateCompany", { country: "ZZ" }, session()), "BAD_REQUEST");

      process.env.LOUEZ_BILLING = "cloud";
      // The store's own country and currency sent back unchanged are no new choice.
      const kept = await run("updateCompany", elsewhere, session());
      assert.equal(kept.company.country, "TN");
      const refusal = await rejects(
        run("updateCompany", { country: "TZ" }, session()),
        "COUNTRY_NOT_SUPPORTED",
      );
      const { supported } = refusal.data.details as { supported: string[] };
      assert.ok(supported.includes("FR"));
      await rejects(run("updateCompany", { currency: "TZS" }, session()), "CURRENCY_NOT_SUPPORTED");
      await rejects(
        run(
          "updateCompany",
          {
            billingAddress: {
              sameAsStore: false,
              address: "1 Road",
              city: "Arusha",
              postalCode: "23100",
              country: "TZ",
            },
          },
          session(),
        ),
        "COUNTRY_NOT_SUPPORTED",
      );
      assert.equal((await storedSettings())?.country, "TN");
    } finally {
      if (billing === undefined) delete process.env.LOUEZ_BILLING;
      else process.env.LOUEZ_BILLING = billing;
    }
  });

  // --- Reservation rules ----------------------------------------------------

  test("rules: a partial update keeps the other rules and sections, and marks nothing", async () => {
    const key = await apiKey();
    const rules = await run(
      "updateReservationRules",
      { minRentalMinutes: 120, turnoverBufferMinutes: 30, automaticExtensions: false },
      key(),
    );
    assert.equal(rules.reservationRules.minRentalMinutes, 120);
    assert.equal(rules.reservationRules.reservationMode, "request");
    assert.equal(rules.reservationRules.contractSignatureMode, "recommended", "the default");
    assert.equal(
      rules.links.dashboard,
      `${TEST_APP_URL}/dashboard/settings/reservations?store=${STORE}`,
    );
    const settings = await storedSettings();
    assert.equal(settings?.currency, "EUR");
    assert.deepEqual(settings?.inspection, SETTINGS.inspection);
    assert.equal(settings?.automaticExtensions, false);
    assert.deepEqual(await marks(), []);

    await rejects(
      run("updateReservationRules", { minRentalMinutes: 600, maxRentalMinutes: 60 }, key()),
      "SETTINGS_INVALID",
    );

    // Whether the contract must be signed before pickup: no confirmation, customers see nothing.
    const signature = await run(
      "updateReservationRules",
      { contractSignatureMode: "required" },
      key(),
    );
    assert.equal(signature.reservationRules.contractSignatureMode, "required");
    assert.equal((await storedSettings())?.contractSignatureMode, "required");
    assert.equal((await storedSettings())?.minRentalMinutes, 120);
  });

  // --- Reservation table ----------------------------------------------------

  test("reservation table: the store's default columns read as Louez's until one is saved", async () => {
    const { columns } = (await run("get", {}, session())).reservationList;
    assert.deepEqual(
      columns.map((column) => column.id),
      ["number", "customer", "status", "startDate", "endDate", "amount", "paymentStatus", "items"],
    );
    assert.deepEqual(
      columns.filter((column) => !column.visible).map((column) => column.id),
      ["items"],
    );

    // Whatever was kept, the settings read a layout that shows a column.
    for (const reservationList of [
      { columns: "all" },
      { columns: [] },
      { columns: [{ id: "x" }] },
    ]) {
      await louezDb.db
        .update(louezDb.stores)
        .set({ settings: { ...SETTINGS, reservationList } as never })
        .where(orm.eq(louezDb.stores.id, STORE));
      assert.deepEqual((await run("get", {}, session())).reservationList.columns, columns);
    }
  });

  test("reservation table: the owner saves the columns, completed, and only them", async () => {
    const before = await storedSettings();
    const saved = await run(
      "updateReservationList",
      {
        columns: [
          { id: "customer", visible: true },
          { id: "items", visible: true },
          { id: "number", visible: false },
        ],
      },
      session(),
    );
    assert.deepEqual(
      saved.reservationList.columns.map((column) => `${column.id}:${column.visible}`),
      [
        "customer:true",
        "items:true",
        "number:false",
        // Left out: after the others, in Louez's order, as Louez shows them.
        "status:true",
        "startDate:true",
        "endDate:true",
        "amount:true",
        "paymentStatus:true",
      ],
    );
    assert.equal(
      saved.links.dashboard,
      `${TEST_APP_URL}/dashboard/reservations?view=list&display=table&store=${STORE}`,
    );
    const { reservationList, ...others } = (await storedSettings()) ?? {};
    assert.deepEqual(others, before, "every other setting as it was");
    assert.deepEqual(reservationList, saved.reservationList);
    assert.deepEqual(
      events.map((event) => event.type === "store.settingsUpdated" && event.section),
      ["reservationList"],
    );
    // Every member starts from it.
    assert.deepEqual(
      (await run("get", {}, session(MEMBER))).reservationList,
      saved.reservationList,
    );
    assert.deepEqual(await marks(), []);
  });

  test("reservation table: only who manages the settings saves it, and a layout is checked strictly", async () => {
    const columns = [{ id: "status" as const, visible: true }];
    await rejects(run("updateReservationList", { columns }, session(MEMBER)), "PERMISSION_DENIED");
    const reader = await apiKey({ permissions: { ...settingsWrite, settings: "read" } });
    await rejects(run("updateReservationList", { columns }, reader()), "PERMISSION_DENIED");
    const memberKey = await apiKey({ userId: MEMBER });
    await rejects(run("updateReservationList", { columns }, memberKey()), "PERMISSION_DENIED");

    const refused: unknown[] = [
      { columns: [] },
      {
        columns: [
          { id: "status", visible: true },
          { id: "status", visible: false },
        ],
      },
      { columns: [{ id: "margin", visible: true }] },
      { columns: [{ id: "status", visible: "yes" }] },
      { columns: [{ id: "status", visible: true, width: 120 }] },
      { columns, density: "compact" },
      // Hidden, every one: the table would show nothing.
      {
        columns: [
          "number",
          "customer",
          "status",
          "startDate",
          "endDate",
          "amount",
          "paymentStatus",
          "items",
        ].map((id) => ({ id, visible: false })),
      },
    ];
    for (const input of refused) {
      await rejects(
        run("updateReservationList", input as { columns: typeof columns }, session()),
        "BAD_REQUEST",
      );
    }
    // Left out, a column takes Louez's visibility: one hidden column alone still shows others.
    const one = await run(
      "updateReservationList",
      { columns: [{ id: "number", visible: false }] },
      await apiKey().then((key) => key()),
    );
    assert.equal(one.reservationList.columns.filter((column) => column.visible).length, 6);
    assert.equal(events.length, 1, "nothing refused was saved");
  });

  test("rules: payment mode needs Stripe, and an agent confirms a mode change", async () => {
    const key = await apiKey();
    await rejects(
      run("updateReservationRules", { reservationMode: "payment" }, session()),
      "STRIPE_REQUIRED",
    );
    await louezDb.db
      .update(louezDb.stores)
      .set({ stripeAccountId: "acct_1", stripeChargesEnabled: true })
      .where(orm.eq(louezDb.stores.id, STORE));

    const input = { reservationMode: "payment" as const, onlinePaymentDepositPercentage: 30 };
    const refusal = await rejects(
      run("updateReservationRules", input, key()),
      "CONFIRMATION_REQUIRED",
    );
    const preview = refusal.data.details?.preview as { summary: string } | undefined;
    assert.match(String(preview?.summary), /paid online/);
    const done = await run(
      "updateReservationRules",
      input,
      key({ "louez-confirmation": tokenOf(refusal) }),
    );
    assert.equal(done.reservationRules.reservationMode, "payment");
    assert.equal(done.reservationRules.onlinePaymentDepositPercentage, 30);

    // The same values again change nothing customers see: no confirmation.
    await run("updateReservationRules", { ...input, advanceNoticeMinutes: 1440 }, key());
  });

  test("rules: the deposit return deadline is off by default, set and cleared, dated, and needs payments write", async () => {
    const deadlineChangedAt = async () => {
      const [row] = await louezDb.db
        .select({ at: louezDb.stores.depositReturnDeadlineChangedAt })
        .from(louezDb.stores)
        .where(orm.eq(louezDb.stores.id, STORE));
      return row?.at ?? null;
    };
    assert.equal(
      (await run("get", {}, session())).reservationRules.depositReturnDeadlineDays,
      null,
    );
    assert.equal(await deadlineChangedAt(), null);

    // A key that may change settings but only read payments may not set it.
    const settingsOnly = await apiKey();
    await rejects(
      run("updateReservationRules", { depositReturnDeadlineDays: 14 }, settingsOnly()),
      "PERMISSION_DENIED",
    );
    // Nor a key that may change payments but not settings.
    const paymentsOnly = await apiKey({
      permissions: { ...settingsWrite, settings: "read", payments: "write" },
    });
    await rejects(
      run("updateReservationRules", { depositReturnDeadlineDays: 14 }, paymentsOnly()),
      "PERMISSION_DENIED",
    );
    // Nor a member, who manages no settings.
    await rejects(
      run("updateReservationRules", { depositReturnDeadlineDays: 14 }, session(MEMBER)),
      "PERMISSION_DENIED",
    );
    assert.equal(await deadlineChangedAt(), null);

    // The rest of the rules stays open to a key without payments write.
    await run("updateReservationRules", { advanceNoticeMinutes: 60 }, settingsOnly());

    const key = await apiKey({ permissions: { ...settingsWrite, payments: "write" } });
    const before = Date.now();
    const set = await run("updateReservationRules", { depositReturnDeadlineDays: 14 }, key());
    assert.equal(set.reservationRules.depositReturnDeadlineDays, 14);
    assert.equal(set.reservationRules.advanceNoticeMinutes, 60);
    assert.equal((await storedSettings())?.depositReturnDeadlineDays, 14);
    const firstChange = await deadlineChangedAt();
    assert.ok(firstChange && firstChange.getTime() >= before - 1_000);
    assert.equal((await run("get", {}, key())).reservationRules.depositReturnDeadlineDays, 14);
    assert.deepEqual(await marks(), [], "no billing snapshot holds it");

    // The same value again leaves its date as it was.
    await run("updateReservationRules", { depositReturnDeadlineDays: 14 }, session());
    assert.deepEqual(await deadlineChangedAt(), firstChange);

    // Out of range is refused by the input.
    await rejects(
      run("updateReservationRules", { depositReturnDeadlineDays: 0 }, key()),
      "BAD_REQUEST",
    );
    await rejects(
      run("updateReservationRules", { depositReturnDeadlineDays: 366 }, key()),
      "BAD_REQUEST",
    );

    // null turns it off, from the dashboard as from a key.
    const cleared = await run(
      "updateReservationRules",
      { depositReturnDeadlineDays: null },
      session(),
    );
    assert.equal(cleared.reservationRules.depositReturnDeadlineDays, null);
    assert.equal((await storedSettings())?.depositReturnDeadlineDays, null);
    assert.ok(((await deadlineChangedAt())?.getTime() ?? 0) >= (firstChange?.getTime() ?? 0));

    // Another store's setting stays as it was.
    assert.equal(
      (await run("get", {}, session(OWNER, OTHER_STORE))).reservationRules
        .depositReturnDeadlineDays,
      null,
    );
  });

  // --- Payment instructions -------------------------------------------------

  test("payment instructions: a session saves at once, one field at a time, and nothing else moves", async () => {
    assert.deepEqual((await run("get", {}, session())).payments.instructions, {
      text: null,
      link: null,
    });
    const saved = await run(
      "updatePaymentInstructions",
      { text: "  Transfer: FR76 3000 4000\nOr cash at pickup  " },
      session(),
    );
    assert.deepEqual(saved.instructions, {
      text: "Transfer: FR76 3000 4000\nOr cash at pickup",
      link: null,
    });
    assert.deepEqual(saved.links, {
      dashboard: `${TEST_APP_URL}/dashboard/settings/payments/instructions?store=${STORE}`,
    });
    assert.deepEqual(events, [
      {
        type: "store.settingsUpdated",
        store: events[0]?.store,
        section: "paymentInstructions",
      },
    ]);

    await run("updatePaymentInstructions", { link: "https://paypal.me/brest-surf" }, session());
    assert.deepEqual((await run("get", {}, session())).payments.instructions, {
      text: "Transfer: FR76 3000 4000\nOr cash at pickup",
      link: "https://paypal.me/brest-surf",
    });
    // The other sections are as they were, and no billing snapshot holds it.
    assert.deepEqual((await storedSettings())?.inspection, SETTINGS.inspection);
    assert.deepEqual(await marks(), []);

    // A blank text clears it, as null does.
    await run("updatePaymentInstructions", { text: "   ", link: null }, session());
    assert.deepEqual((await run("get", {}, session())).payments.instructions, {
      text: null,
      link: null,
    });
    await rejects(run("updatePaymentInstructions", {}, session()), "NOTHING_TO_UPDATE");
    await rejects(
      run("updatePaymentInstructions", { text: "Cash" }, session(MEMBER)),
      "PERMISSION_DENIED",
    );
  });

  test("payment instructions: the link is an https page, with nothing that passes for its host", async () => {
    for (const link of [
      "http://paypal.me/store",
      "javascript:alert(1)",
      "paypal.me/store",
      "https://paypal.me@evil.test/pay",
      `https://pay.test/${"a".repeat(500)}`,
    ]) {
      await rejects(run("updatePaymentInstructions", { link }, session()), "BAD_REQUEST");
    }
    await rejects(
      run("updatePaymentInstructions", { text: "a".repeat(501) }, session()),
      "BAD_REQUEST",
    );
    assert.equal((await storedSettings())?.paymentInstructions, undefined);
  });

  test("payment instructions: a person approves what an agent writes, even with confirmations off", async () => {
    const key = await apiKey();
    await louezDb.db.update(louezDb.apiKeys).set({ confirmSensitive: false });
    const refusal = await rejects(
      run("updatePaymentInstructions", { text: "Transfer: DE00 0000" }, key()),
      "APPROVAL_REQUIRED",
    );
    const { preview, approval } = refusal.data.details as {
      preview: { details: { changes: unknown } };
      approval: { id: string };
    };
    assert.deepEqual(preview.details.changes, {
      text: { from: null, to: "Transfer: DE00 0000" },
    });
    assert.ok(approval.id);
    assert.equal((await storedSettings())?.paymentInstructions, undefined);
    assert.deepEqual(events, []);
  });

  test("rules: the unbilled evening pickup is off by default, set with its time, and turned off", async () => {
    const key = await apiKey();
    assert.equal((await run("get", {}, key())).reservationRules.pickupDayUnbilled, null);

    const rule = { enabled: true, cutoffTime: "17:30" };
    const set = await run("updateReservationRules", { pickupDayUnbilled: rule }, key());
    assert.deepEqual(set.reservationRules.pickupDayUnbilled, rule);
    assert.deepEqual((await storedSettings())?.pickupDayUnbilled, rule);
    assert.deepEqual((await run("get", {}, key())).reservationRules.pickupDayUnbilled, rule);

    // Its time is 16:00 when left out, and a time of day on 24 hours.
    const defaulted = await run(
      "updateReservationRules",
      { pickupDayUnbilled: { enabled: true } },
      key(),
    );
    assert.deepEqual(defaulted.reservationRules.pickupDayUnbilled, {
      enabled: true,
      cutoffTime: "16:00",
    });
    await rejects(
      run(
        "updateReservationRules",
        { pickupDayUnbilled: { enabled: true, cutoffTime: "24:00" } },
        key(),
      ),
      "BAD_REQUEST",
    );

    const off = await run("updateReservationRules", { pickupDayUnbilled: null }, key());
    assert.equal(off.reservationRules.pickupDayUnbilled, null);
    assert.equal((await run("get", {}, key())).reservationRules.pickupDayUnbilled, null);
  });

  // --- Business hours -------------------------------------------------------

  test("hours: named days change, the others stay, closures get ids", async () => {
    const key = await apiKey();
    const hours = await run(
      "updateBusinessHours",
      {
        enabled: true,
        schedule: {
          monday: {
            isOpen: true,
            ranges: [
              { openTime: "09:00", closeTime: "12:00" },
              { openTime: "14:00", closeTime: "19:00" },
            ],
          },
          sunday: { isOpen: true, ranges: [{ openTime: "10:00", closeTime: "17:00" }] },
        },
        closurePeriods: [{ name: "Noël", startDate: "2026-12-24", endDate: "2026-12-26" }],
      },
      key(),
    );
    assert.equal(hours.businessHours.enabled, true);
    assert.equal(hours.businessHours.schedule.monday.ranges.length, 2);
    assert.equal(hours.businessHours.schedule.sunday.isOpen, true);
    assert.deepEqual(hours.businessHours.schedule.tuesday, {
      isOpen: true,
      ranges: [{ openTime: "09:00", closeTime: "18:00" }],
    });
    const [closure] = hours.businessHours.closurePeriods;
    assert.ok(closure?.id);
    const stored = (await storedSettings())?.businessHours;
    assert.equal(stored?.schedule[0].isOpen, true);
    assert.equal(stored?.schedule[1].ranges[1]?.closeTime, "19:00");

    const kept = await run("updateBusinessHours", { enabled: false }, key());
    assert.equal(kept.businessHours.closurePeriods[0]?.id, closure?.id);
    assert.equal(kept.businessHours.schedule.monday.ranges.length, 2);

    await rejects(
      run(
        "updateBusinessHours",
        {
          schedule: {
            friday: {
              isOpen: true,
              ranges: [
                { openTime: "09:00", closeTime: "13:00" },
                { openTime: "12:00", closeTime: "18:00" },
              ],
            },
          },
        },
        key(),
      ),
      "BAD_REQUEST",
    );
  });

  // --- Delivery and locations -----------------------------------------------

  test("delivery: needs coordinates, takes decimal strings, and an agent confirms", async () => {
    await louezDb.db
      .update(louezDb.stores)
      .set({ latitude: null, longitude: null })
      .where(orm.eq(louezDb.stores.id, STORE));
    await rejects(
      run("updateDelivery", { enabled: true }, session()),
      "STORE_COORDINATES_REQUIRED",
    );
    await louezDb.db
      .update(louezDb.stores)
      .set({ latitude: "48.3904000", longitude: "-4.4861000" })
      .where(orm.eq(louezDb.stores.id, STORE));

    const key = await apiKey();
    const input = {
      enabled: true,
      pricePerKm: "0.80",
      minimumFee: "5",
      freeDeliveryThreshold: "150.00",
    };
    const refusal = await rejects(run("updateDelivery", input, key()), "CONFIRMATION_REQUIRED");
    const done = await run(
      "updateDelivery",
      input,
      key({ "louez-confirmation": tokenOf(refusal) }),
    );
    assert.deepEqual(done.delivery, {
      enabled: true,
      mode: "optional",
      multiLocationEnabled: false,
      perProductDeliveryModeEnabled: false,
      distanceUnit: "km",
      pricePerDistanceUnit: "0.80",
      pricePerKm: "0.80",
      freeDistance: null,
      minimumFee: "5.00",
      maximumDistance: null,
      maximumDistanceKm: null,
      freeDeliveryThreshold: "150.00",
      minimumOrderAmountForDelivery: null,
      currency: "EUR",
    });
    const { distanceUnit, ...stored } = (await storedSettings())?.delivery ?? {};
    assert.equal(distanceUnit, "km");
    assert.equal("pricePerKm" in stored && stored.pricePerKm, 0.8);
    await rejects(run("updateDelivery", { pricePerKm: "1,5" }, key()), "BAD_REQUEST");
  });

  test("delivery: a distance offered on each leg is set, kept, cleared, and confirmed by an agent", async () => {
    const stored = async () => (await storedSettings())?.delivery?.freeDistance;
    const set = await run("updateDelivery", { freeDistance: "10" }, session());
    assert.equal(set.delivery.freeDistance, "10.00");
    assert.equal(await stored(), 10);

    // Another field changed: it stays.
    await run("updateDelivery", { pricePerKm: "1.50" }, session());
    assert.equal((await run("get", {}, session())).delivery.freeDistance, "10.00");

    // 0 offers nothing: kept as none, like null.
    for (const none of ["0", null]) {
      await run("updateDelivery", { freeDistance: "10" }, session());
      const cleared = await run("updateDelivery", { freeDistance: none }, session());
      assert.equal(cleared.delivery.freeDistance, null);
      assert.equal(await stored(), null);
    }

    for (const invalid of ["1,5", "-1", "500.01", "9.999", "9.9999"]) {
      await rejects(run("updateDelivery", { freeDistance: invalid }, session()), "BAD_REQUEST");
    }
    assert.equal(await stored(), null);

    // An agent confirms the change, with the value before and after.
    const key = await apiKey();
    const refusal = await rejects(
      run("updateDelivery", { freeDistance: "7.5" }, key()),
      "CONFIRMATION_REQUIRED",
    );
    assert.match(JSON.stringify(refusal.data), /"freeDistance":\{"from":null,"to":7\.5\}/);
    assert.equal(await stored(), null, "nothing written before the confirmation");
    const done = await run(
      "updateDelivery",
      { freeDistance: "7.5" },
      key({ "louez-confirmation": tokenOf(refusal) }),
    );
    assert.equal(done.delivery.freeDistance, "7.50");
  });

  test("delivery: products set their own mode once the store turns it on, and keep it through other changes", async () => {
    const turnedOn = await run(
      "updateDelivery",
      { enabled: true, perProductDeliveryModeEnabled: true },
      session(),
    );
    assert.equal(turnedOn.delivery.perProductDeliveryModeEnabled, true);
    assert.equal((await storedSettings())?.delivery?.perProductDeliveryModeEnabled, true);

    // Another field changed, delivery turned off and on again: the choice stays.
    await run("updateDelivery", { pricePerKm: "2.00" }, session());
    await run("updateDelivery", { enabled: false }, session());
    assert.equal((await run("get", {}, session())).delivery.perProductDeliveryModeEnabled, true);
    await run("updateDelivery", { enabled: true }, session());
    assert.equal((await storedSettings())?.delivery?.perProductDeliveryModeEnabled, true);

    // An agent confirms the change, with the value before and after.
    const key = await apiKey();
    const refusal = await rejects(
      run("updateDelivery", { perProductDeliveryModeEnabled: false }, key()),
      "CONFIRMATION_REQUIRED",
    );
    assert.match(JSON.stringify(refusal.data), /perProductDeliveryModeEnabled/);
    const turnedOff = await run(
      "updateDelivery",
      { perProductDeliveryModeEnabled: false },
      key({ "louez-confirmation": tokenOf(refusal) }),
    );
    assert.equal(turnedOff.delivery.perProductDeliveryModeEnabled, false);
    assert.equal((await storedSettings())?.delivery?.perProductDeliveryModeEnabled, false);
  });

  describe("delivery distances in miles", () => {
    const MILES = {
      enabled: true,
      distanceUnit: "mi",
      pricePerDistanceUnit: "2.00",
      maximumDistance: 10,
    } as const;

    test("the price and the maximum stay as typed; the fields named after the kilometre are null", async () => {
      const updated = await run("updateDelivery", MILES, session());
      const read = await run("get", {}, session());
      for (const delivery of [updated.delivery, read.delivery]) {
        assert.equal(delivery.distanceUnit, "mi");
        assert.equal(delivery.pricePerDistanceUnit, "2.00");
        assert.equal(delivery.maximumDistance, 10);
        assert.equal(delivery.pricePerKm, null);
        assert.equal(delivery.maximumDistanceKm, null);
      }
      const stored = (await storedSettings())?.delivery;
      assert.ok(stored?.distanceUnit === "mi");
      assert.equal(stored.pricePerMile, 2);
      assert.ok(!("pricePerKm" in stored), "no price per kilometre is kept beside it");
    });

    test("an agent confirms the unit with the values it applies to", async () => {
      const key = await apiKey();
      const refusal = await rejects(run("updateDelivery", MILES, key()), "CONFIRMATION_REQUIRED");
      const preview = JSON.stringify(refusal.data);
      assert.match(preview, /distances in mi/);
      assert.match(preview, /distanceUnit/);
      assert.match(preview, /pricePerDistanceUnit/);
      const updated = await run(
        "updateDelivery",
        MILES,
        key({ "louez-confirmation": tokenOf(refusal) }),
      );
      assert.equal(updated.delivery.distanceUnit, "mi");
    });

    test("a store in miles refuses a price or a maximum in kilometres, and keeps its own", async () => {
      await run("updateDelivery", MILES, session());
      const before = await storedSettings();
      for (const input of [
        { pricePerKm: "1.50" },
        { maximumDistanceKm: 20 },
        { maximumDistanceKm: null },
        { distanceUnit: "mi", pricePerDistanceUnit: "2.00", maximumDistanceKm: 20 },
      ] as const) {
        const refusal = await rejects(
          run("updateDelivery", input, session()),
          "DISTANCE_UNIT_MISMATCH",
        );
        assert.equal(refusal.data.details?.distanceUnit, "mi");
      }
      assert.deepEqual(await storedSettings(), before);
    });

    test("a distance sent under a name the API does not have is refused, never left out in silence", async () => {
      await run("updateDelivery", MILES, session());
      const before = await storedSettings();
      await rejects(
        // @ts-expect-error -- no such field
        run("updateDelivery", { pricePerDistanceUnit: "3", maxDeliveryDistance: 20 }, session()),
        "BAD_REQUEST",
      );
      assert.deepEqual(await storedSettings(), before);
    });

    test("a radius shorter than a mile is kept", async () => {
      const { delivery } = await run(
        "updateDelivery",
        { ...MILES, maximumDistance: 0.62 },
        session(),
      );
      assert.equal(delivery.maximumDistance, 0.62);
      await rejects(run("updateDelivery", { maximumDistance: 0 }, session()), "BAD_REQUEST");
    });

    test("another unit comes with its price, and its maximum when the store has one", async () => {
      await rejects(
        run("updateDelivery", { distanceUnit: "mi" }, session()),
        "DISTANCE_TERMS_REQUIRED",
      );
      // No maximum is stored: the price is enough.
      await run("updateDelivery", { distanceUnit: "mi", pricePerDistanceUnit: "2" }, session());
      await run("updateDelivery", { maximumDistance: 10 }, session());
      await rejects(
        run("updateDelivery", { distanceUnit: "km", pricePerDistanceUnit: "1.24" }, session()),
        "DISTANCE_TERMS_REQUIRED",
      );
      // Back to kilometres, under the names a store in kilometres still has.
      const back = await run(
        "updateDelivery",
        { distanceUnit: "km", pricePerKm: "1.24", maximumDistanceKm: 16 },
        session(),
      );
      assert.equal(back.delivery.pricePerDistanceUnit, "1.24");
      assert.equal(back.delivery.pricePerKm, "1.24");
      assert.equal(back.delivery.maximumDistance, 16);
      assert.equal(back.delivery.maximumDistanceKm, 16);
    });

    test("the same value under both names is refused", async () => {
      await rejects(
        run("updateDelivery", { pricePerKm: "1", pricePerDistanceUnit: "1" }, session()),
        "SETTINGS_INVALID",
      );
      await rejects(
        run("updateDelivery", { maximumDistanceKm: 5, maximumDistance: 5 }, session()),
        "SETTINGS_INVALID",
      );
    });

    test("another field changed, or another country, keeps the unit and its values", async () => {
      await run("updateDelivery", MILES, session());
      await run("updateDelivery", { minimumFee: "5" }, session());
      await run("updateCompany", { country: "FR", currency: "EUR" }, session());
      const inMiles = (await run("get", {}, session())).delivery;
      assert.equal(inMiles.distanceUnit, "mi");
      assert.equal(inMiles.pricePerDistanceUnit, "2.00");
      assert.equal(inMiles.maximumDistance, 10);

      const other = session(OWNER, OTHER_STORE);
      await run("updateCompany", { country: "US", currency: "USD" }, other);
      assert.equal((await run("get", {}, other)).delivery.distanceUnit, "km");
    });
  });

  test("locations: create, update, hide; another store's point is not found; 50 at most", async () => {
    const key = await apiKey();
    const created = await run(
      "createLocation",
      {
        name: "Plage du Moulin Blanc",
        address: "Rue du Moulin Blanc",
        latitude: 48.39,
        longitude: -4.43,
      },
      key(),
    );
    assert.equal(created.country, "FR");
    assert.equal(created.isActive, true);
    assert.equal(
      created.links.dashboard,
      `${TEST_APP_URL}/dashboard/settings/delivery?store=${STORE}`,
    );

    const renamed = await run(
      "updateLocation",
      { id: created.id, name: "Moulin Blanc", city: "Brest" },
      key(),
    );
    assert.equal(renamed.name, "Moulin Blanc");
    assert.equal(renamed.address, "Rue du Moulin Blanc");
    assert.equal(renamed.latitude, 48.39);
    const hidden = await run("setLocationActive", { id: created.id, isActive: false }, key());
    assert.equal(hidden.isActive, false);
    assert.equal((await run("get", {}, session())).locations[0]?.id, created.id);

    const other = await apiKey({ storeId: OTHER_STORE });
    await rejects(
      run("updateLocation", { id: created.id, name: "Mine" }, other()),
      "LOCATION_NOT_FOUND",
    );
    await rejects(
      run("setLocationActive", { id: created.id, isActive: true }, other()),
      "LOCATION_NOT_FOUND",
    );

    await louezDb.db.insert(louezDb.storeLocations).values(
      Array.from({ length: 49 }, (_, index) => ({
        id: `st_loc_${String(index).padStart(14, "0")}`,
        storeId: STORE,
        name: `Point ${index}`,
        address: "Quai",
      })),
    );
    await rejects(
      run("createLocation", { name: "One more", address: "Quai" }, key()),
      "LOCATION_LIMIT_REACHED",
    );
    // The other store has its own count.
    await run("createLocation", { name: "B point", address: "Quai" }, other());
  });

  // --- Taxes ----------------------------------------------------------------

  test("taxes: a rate change marks the store's reservations; a label does not; an agent confirms", async () => {
    await louezDb.db
      .update(louezDb.stores)
      .set({ settings: { ...SETTINGS, tax: EXCLUSIVE_20 } })
      .where(orm.eq(louezDb.stores.id, STORE));
    await reservation("st_res_taxed");
    await reservation("st_res_elsewhere", OTHER_STORE);

    await run("updateTaxes", { defaultRate: 10 }, session());
    assert.deepEqual(await marks(), [{ type: "reservation", id: "st_res_taxed" }]);

    await louezDb.db.delete(louezDb.billingSyncQueue);
    const labelled = await run("updateTaxes", { taxLabel: "VAT", taxNumber: "FR123" }, session());
    assert.equal(labelled.taxes.taxLabel, "VAT");
    assert.equal(labelled.taxes.defaultRate, 10);
    assert.deepEqual(await marks(), []);

    const key = await apiKey();
    const refusal = await rejects(
      run("updateTaxes", { displayMode: "inclusive" }, key()),
      "CONFIRMATION_REQUIRED",
    );
    await run(
      "updateTaxes",
      { displayMode: "inclusive" },
      key({ "louez-confirmation": tokenOf(refusal) }),
    );
    assert.deepEqual(await marks(), [{ type: "reservation", id: "st_res_taxed" }]);
    const cleared = await run("updateTaxes", { taxNumber: null }, session());
    assert.equal(cleared.taxes.taxNumber, null);
  });

  // --- Concurrency and retries ----------------------------------------------

  test("two writes of different sections at once keep both changes", async () => {
    await raceOnLockedRow<unknown>(database, { table: "stores", id: STORE }, [
      () => run("updateReservationRules", { minRentalMinutes: 240 }, session()),
      () => run("updateTaxes", { enabled: true }, session()),
      () => run("updateLegal", { footerNote: "Both" }, session()),
      () =>
        run("updateReservationList", { columns: [{ id: "amount", visible: false }] }, session()),
    ]);
    const settings = await storedSettings();
    assert.equal(settings?.minRentalMinutes, 240);
    assert.equal(settings?.tax?.enabled, true);
    assert.equal(settings?.footerNote, "Both");
    assert.deepEqual(settings?.reservationList?.columns[0], { id: "amount", visible: false });
  });

  test("a writer outside these procedures keeps a section saved while it waited", async () => {
    // Taxes take the lock first, then the store's launch queues behind them:
    // it reads the settings once it holds the lock, so it keeps the taxes.
    const { goLive } = await import("../../services/launch");
    const holder = await database.connect();
    try {
      await holder.beginTransaction();
      await holder.query("SELECT id FROM `stores` WHERE id = ? FOR UPDATE", [STORE]);
      const taxes = run("updateTaxes", { enabled: true }, session());
      await waitForLockWaits(holder, database.name, 1);
      const onboarding = goLive(
        {
          storeId: STORE,
          store: { id: STORE, name: "Brest Surf", slug: "st-brest-surf", ownerUserId: OWNER },
          afterCommit: ports.afterCommit,
          userId: OWNER,
          transport: "rpc",
          credential: { kind: "session", clientName: null },
        },
        { reservationMode: "payment" },
        { urls: ports.urls, hostedBy: null },
      );
      await waitForLockWaits(holder, database.name, 2);
      await holder.commit();
      await Promise.all([taxes, onboarding]);
    } finally {
      await holder.end();
    }
    const settings = await storedSettings();
    assert.equal(settings?.tax?.enabled, true);
    assert.equal(settings?.reservationMode, "payment");
    assert.deepEqual(settings?.inspection, SETTINGS.inspection);
  });

  test("an idempotent retry returns the first answer without a second point", async () => {
    const key = await apiKey();
    const first = await run(
      "createLocation",
      { name: "Port", address: "Quai" },
      key({ "idempotency-key": "loc-1" }),
    );
    const replay = key({ "idempotency-key": "loc-1" });
    const second = await run("createLocation", { name: "Port", address: "Quai" }, replay);
    assert.equal(second.id, first.id);
    assert.equal(replay.receipt.replayed, true);
    assert.equal((await run("get", {}, session())).locations.length, 1);
  });
});

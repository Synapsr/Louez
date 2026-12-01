import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import {
  createTestDatabase,
  raceOnOpenTransaction,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "@louez/db/testing";

import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";
import type { ApiEvent } from "../../platform/ports";

import { createMemoryStorage } from "../../platform/memory-storage";
import { createTestImageFetch } from "../../platform/test-image-fetch";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls, TEST_APP_URL } from "../../platform/test-urls";

// What the image ownership checks read, before the modules that read them load.
process.env.AUTH_SECRET ??= "online-store-test-secret";
process.env.S3_PUBLIC_URL = "https://files.louez.test";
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

// Image imports by URL go through a fake transport: nothing leaves the process.
const imageFetch = createTestImageFetch();
mock.module("@louez/auth/guarded-fetch", { namedExports: imageFetch.namedExports });

// A dashboard session, read from a test header: Better Auth stays out.
const SESSION_HEADER = "x-test-session-user";
mock.module("@louez/auth", {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@os.test` } } : null;
        },
      },
    },
  },
});

// The online store procedures end to end, through `call()`: the editor's
// sections, the look and its images, and the store's web address.

const OWNER = "os_owner_user_000001";
const MEMBER = "os_member_user_00001";
const STORE = "os_store_a_000000001";
const OTHER_STORE = "os_store_b_000000001";
const SETTINGS = {
  reservationMode: "request",
  advanceNoticeMinutes: 60,
  currency: "EUR",
  seo: { googleSiteVerification: "existing-owner-token" },
} as const;
const LOGO = `https://files.louez.test/${STORE}/logo/aaaaaaaaaaaaaaaaaaaaa.png`;
const OTHER_LOGO = `https://files.louez.test/${OTHER_STORE}/logo/aaaaaaaaaaaaaaaaaaaaa.png`;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe("online store procedures (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let orm: typeof import("drizzle-orm");
  let apiKeys: typeof import("../../services/api-keys");
  let router: typeof import("./online-store").dashboardOnlineStoreRouter;

  const events: ApiEvent[] = [];
  const storage = createMemoryStorage();
  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    runReservationEffects: async () => {},
    insurance: { createContract: async () => null, cancelContract: async () => {} },
    newStores: createTestNewStores(),
    dispatchEffects: () => {},
    storage,
    urls: createTestUrls(),
    afterCommit: (event: ApiEvent) => {
      events.push(event);
    },
  };

  before(async () => {
    database = await createTestDatabase("api_online_store");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    orm = await import("drizzle-orm");
    apiKeys = await import("../../services/api-keys");
    ({ dashboardOnlineStoreRouter: router } = await import("./online-store"));

    await louezDb.db.insert(louezDb.users).values([
      { id: OWNER, email: "owner@os.test" },
      { id: MEMBER, email: "member@os.test" },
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
    await db.delete(louezDb.stores);
    await db.insert(louezDb.stores).values([
      {
        id: STORE,
        userId: OWNER,
        name: "Brest Surf",
        slug: "os-brest-surf",
        settings: SETTINGS,
        onboardingCompleted: true,
      },
      { id: OTHER_STORE, userId: OWNER, name: "Other", slug: "os-other", settings: SETTINGS },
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
  const onlineStoreWrite: Permissions = {
    reservations: "read",
    products: "read",
    customers: "read",
    categories: "read",
    payments: "read",
    analytics: "read",
    settings: "read",
    online_store: "write",
  };

  async function apiKey(
    options: { permissions?: Permissions; storeId?: string; userId?: string } = {},
  ) {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: options.storeId ?? STORE,
      userId: options.userId ?? OWNER,
      name: "Storefront agent",
      permissions: options.permissions ?? onlineStoreWrite,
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
      path: ["dashboard", "onlineStore"],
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

  async function storeRow(storeId = STORE) {
    const [row] = await louezDb.db
      .select({
        slug: louezDb.stores.slug,
        settings: louezDb.stores.settings,
        theme: louezDb.stores.theme,
        logoUrl: louezDb.stores.logoUrl,
      })
      .from(louezDb.stores)
      .where(orm.eq(louezDb.stores.id, storeId));
    return row;
  }

  async function storeMarks() {
    const { billingSyncQueue: queue, db } = louezDb;
    return db
      .select({ id: queue.aggregateId })
      .from(queue)
      .where(orm.eq(queue.aggregateType, "store"));
  }

  // --- Web address ----------------------------------------------------------

  test("the slug check names the store's own address, a taken one and a reserved one", async () => {
    const key = await apiKey();
    assert.deepEqual(await run("checkSlugAvailability", { slug: "os-brest-surf" }, key()), {
      slug: "os-brest-surf",
      available: false,
      reason: null,
      suggestions: [],
      current: true,
    });
    const taken = await run("checkSlugAvailability", { slug: "os-other" }, key());
    assert.equal(taken.reason, "taken");
    assert.equal(taken.current, false);
    assert.ok(taken.suggestions.length > 0);
    assert.equal(
      (await run("checkSlugAvailability", { slug: "dashboard" }, key())).reason,
      "reserved",
    );
    assert.equal((await run("checkSlugAvailability", { slug: "os-free" }, key())).available, true);
  });

  test("a session moves the store at once and marks it; the same, taken or reserved address is refused", async () => {
    const moved = await run("updateSlug", { slug: "os-brest-surf-school" }, session());
    assert.equal(moved.previousSlug, "os-brest-surf");
    assert.equal(moved.oldLinksRedirect, false);
    assert.equal(moved.storefrontUrl, ports.urls.storefront("os-brest-surf-school", "/"));
    assert.equal(moved.links.dashboard, `${TEST_APP_URL}/online-store/identity?store=${STORE}`);
    assert.equal((await storeRow())?.slug, "os-brest-surf-school");
    assert.deepEqual(await storeMarks(), [{ id: STORE }]);
    assert.deepEqual(events.at(-1), {
      type: "store.slugChanged",
      store: { id: STORE, name: "Brest Surf", slug: "os-brest-surf-school", ownerUserId: OWNER },
      previousSlug: "os-brest-surf",
    });

    await rejects(
      run("updateSlug", { slug: "os-brest-surf-school" }, session()),
      "STORE_SLUG_UNCHANGED",
    );
    const taken = await rejects(
      run("updateSlug", { slug: "os-other" }, session()),
      "STORE_SLUG_TAKEN",
    );
    const suggestions = taken.data.details?.suggestions as string[] | undefined;
    assert.ok((suggestions ?? []).length > 0);
    // The app's own first segments, which the proxy routes before any store.
    for (const slug of ["dashboard", "online-store", "active-store"]) {
      await rejects(run("updateSlug", { slug }, session()), "BAD_REQUEST");
      const check = await run("checkSlugAvailability", { slug }, session());
      assert.equal(check.reason, "reserved", slug);
    }
  });

  test("an agent confirms a slug change; a tampered, replayed or stale token is refused", async () => {
    const key = await apiKey();
    const refusal = await rejects(
      run("updateSlug", { slug: "os-new" }, key()),
      "CONFIRMATION_REQUIRED",
    );
    const preview = refusal.data.details?.preview as {
      summary: string;
      details: { previousUrl: string; url: string; oldLinksRedirect: boolean; online: boolean };
    };
    assert.match(preview.summary, /stops working/);
    assert.deepEqual(preview.details, {
      previousUrl: ports.urls.storefront("os-brest-surf", "/"),
      url: ports.urls.storefront("os-new", "/"),
      oldLinksRedirect: false,
      online: true,
    });
    assert.equal((await storeRow())?.slug, "os-brest-surf");

    const token = tokenOf(refusal);
    await rejects(
      run("updateSlug", { slug: "os-new" }, key({ "louez-confirmation": `${token}x` })),
      "CONFIRMATION_INVALID",
    );
    await rejects(
      run("updateSlug", { slug: "os-newer" }, key({ "louez-confirmation": token })),
      "CONFIRMATION_INVALID",
    );
    await run("updateSlug", { slug: "os-new" }, key({ "louez-confirmation": token }));
    assert.equal((await storeRow())?.slug, "os-new");
    await rejects(
      run("updateSlug", { slug: "os-brest-surf" }, key({ "louez-confirmation": token })),
      "CONFIRMATION_INVALID",
    );

    // The address changes between the preview and the call: the token is void.
    const second = await rejects(
      run("updateSlug", { slug: "os-later" }, key()),
      "CONFIRMATION_REQUIRED",
    );
    await run("updateSlug", { slug: "os-meanwhile" }, session());
    await rejects(
      run("updateSlug", { slug: "os-later" }, key({ "louez-confirmation": tokenOf(second) })),
      "CONFIRMATION_INVALID",
    );
  });

  test("two stores taking the same address at once: one gets it, the other is told it is taken", async () => {
    const results = await raceOnOpenTransaction(
      database,
      async (holder) => {
        // Both calls pass the check, then wait on their store's lock.
        await holder.query("SELECT id FROM `stores` WHERE id IN (?, ?) FOR UPDATE", [
          STORE,
          OTHER_STORE,
        ]);
      },
      [STORE, OTHER_STORE].map(
        (store) => () =>
          run("updateSlug", { slug: "os-contested" }, session(OWNER, store)).then(
            () => "moved",
            (error: { data?: { code?: string } }) => error.data?.code ?? String(error),
          ),
      ),
    );
    assert.deepEqual(results.sort(), ["STORE_SLUG_TAKEN", "moved"]);
  });

  test("a launch that commits while the slug change waits voids its token", async () => {
    const key = await apiKey({ storeId: OTHER_STORE });
    const refusal = await rejects(
      run("updateSlug", { slug: "os-launched" }, key()),
      "CONFIRMATION_REQUIRED",
    );
    const preview = refusal.data.details?.preview as { details: { online: boolean } } | undefined;
    assert.equal(preview?.details.online, false);
    const [result] = await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("UPDATE `stores` SET onboarding_completed = 1 WHERE id = ?", [
          OTHER_STORE,
        ]);
      },
      [
        () =>
          run(
            "updateSlug",
            { slug: "os-launched" },
            key({ "louez-confirmation": tokenOf(refusal) }),
          ).then(
            () => "moved",
            (error: { data?: { code?: string } }) => error.data?.code ?? String(error),
          ),
      ],
    );
    assert.equal(result, "CONFIRMATION_INVALID");
    assert.equal((await storeRow(OTHER_STORE))?.slug, "os-other");
  });

  test("an editor save that waited for a rename names the store's new address", async () => {
    await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("UPDATE `stores` SET slug = 'os-renamed' WHERE id = ?", [STORE]);
      },
      [() => run("updateAppearance", { mode: "dark" }, session())],
    );
    assert.deepEqual(events.at(-1), {
      type: "store.storefrontUpdated",
      store: { id: STORE, name: "Brest Surf", slug: "os-renamed", ownerUserId: OWNER },
      themeChanged: true,
    });
  });

  // --- The editor -----------------------------------------------------------

  test("members and keys without the online store cannot save, nor read the slug check", async () => {
    await rejects(
      run("update", { seo: { googleSiteVerification: "x" } }, session(MEMBER)),
      "PERMISSION_DENIED",
    );
    await rejects(
      run("update", { seo: { shareImageUrl: null } }, session(MEMBER)),
      "PERMISSION_DENIED",
    );
    const old = await apiKey({ permissions: { ...onlineStoreWrite, online_store: undefined } });
    await rejects(run("checkSlugAvailability", { slug: "os-x" }, old()), "PERMISSION_DENIED");
    const memberKey = await apiKey({ userId: MEMBER });
    await rejects(run("updateAppearance", { mode: "dark" }, memberKey()), "PERMISSION_DENIED");
    assert.deepEqual((await storeRow())?.settings, SETTINGS);
  });

  test("the editor saves a verified token, clears it, and keeps it when only the share image changes", async () => {
    const saved = await run(
      "update",
      {
        seo: {
          googleSiteVerification:
            '<meta name="google-site-verification" content="new-owner-token" />',
        },
      },
      session(),
    );
    assert.equal(saved.links.dashboard, `${TEST_APP_URL}/online-store/identity?store=${STORE}`);
    assert.deepEqual((await storeRow())?.settings, {
      ...SETTINGS,
      seo: { googleSiteVerification: "new-owner-token" },
    });

    await run("update", { seo: { shareImageUrl: null } }, session());
    assert.equal((await storeRow())?.settings?.seo?.googleSiteVerification, "new-owner-token");
    assert.equal((await storeRow())?.theme?.shareImageUrl, null);

    await run("update", { seo: { googleSiteVerification: "  " } }, session());
    assert.deepEqual((await storeRow())?.settings, {
      ...SETTINGS,
      seo: { googleSiteVerification: null },
    });

    for (const token of ['"><script>alert(1)</script>', "token with spaces", "x".repeat(201)]) {
      await rejects(
        run("update", { seo: { googleSiteVerification: token } }, session()),
        "BAD_REQUEST",
      );
    }
  });

  async function allowsSearchIndexing(storeId = STORE) {
    const [row] = await louezDb.db
      .select({ allowSearchIndexing: louezDb.stores.allowSearchIndexing })
      .from(louezDb.stores)
      .where(orm.eq(louezDb.stores.id, storeId));
    return row?.allowSearchIndexing;
  }

  async function marketplaceChannel(storeId: string) {
    const { db, storeMarketplaceChannels: channels } = louezDb;
    const [row] = await db.select().from(channels).where(orm.eq(channels.storeId, storeId));
    return row;
  }

  test("the editor hides the store from search engines and shows it again; a member cannot", async () => {
    await rejects(
      run("update", { seo: { allowSearchIndexing: false } }, session(MEMBER)),
      "PERMISSION_DENIED",
    );
    assert.equal(await allowsSearchIndexing(), true, "a store is indexable by default");

    await run("update", { seo: { allowSearchIndexing: false } }, session());
    assert.equal(await allowsSearchIndexing(), false);
    assert.deepEqual((await storeRow())?.settings, SETTINGS, "the other seo fields stay");

    await run("update", { seo: { shareImageUrl: null } }, session());
    assert.equal(await allowsSearchIndexing(), false, "a save without the field keeps it");

    await run("update", { seo: { allowSearchIndexing: true } }, session());
    assert.equal(await allowsSearchIndexing(), true);
  });

  test("hiding the store withdraws its live marketplace channel in the same write, never one already off", async () => {
    const { db, storeMarketplaceChannels: channels } = louezDb;
    await db.delete(channels);
    await db.insert(channels).values([
      {
        storeId: STORE,
        enabledByOwner: true,
        status: "published",
        publishedAt: new Date(Date.now() - 86_400_000),
        version: 3,
      },
      {
        storeId: OTHER_STORE,
        enabledByOwner: false,
        status: "disabled",
        statusReason: "disabled_by_owner",
        version: 2,
      },
    ]);

    await run("update", { seo: { allowSearchIndexing: false } }, session());
    const withdrawn = await marketplaceChannel(STORE);
    assert.equal(withdrawn?.status, "paused", "published once: reeent delists it on its sync");
    assert.equal(withdrawn?.enabledByOwner, false);
    assert.equal(withdrawn?.statusReason, "search_indexing_disabled");
    assert.ok(withdrawn?.ownerDecidedAt, "the default publication never brings it back");
    assert.ok(withdrawn?.disabledAt);
    assert.equal(withdrawn?.version, 4);
    assert.deepEqual(await storeMarks(), [{ id: STORE }], "the channel is in the billing snapshot");

    // Saved hidden again: the channel is off already and stays as it is.
    await run("update", { seo: { allowSearchIndexing: false } }, session());
    assert.equal((await marketplaceChannel(STORE))?.version, 4);

    await run("update", { seo: { allowSearchIndexing: false } }, session(OWNER, OTHER_STORE));
    const ownerOff = await marketplaceChannel(OTHER_STORE);
    assert.equal(ownerOff?.statusReason, "disabled_by_owner");
    assert.equal(ownerOff?.version, 2);
    await db.delete(channels);
  });

  test("the editor's identity takes the store's own images only, and refreshes the theme cache", async () => {
    const identity = {
      name: "Brest Surf",
      tagline: "<p>Waves all year</p>",
      description: "<p>Boards</p>",
      locale: "fr",
      logoUrl: LOGO,
      theme: { mode: "dark" as const, primaryColor: "#112233" },
    };
    await run("update", { identity }, session());
    const row = await storeRow();
    assert.equal(row?.logoUrl, LOGO);
    assert.equal(row?.theme?.mode, "dark");
    assert.deepEqual(events.at(-1), {
      type: "store.storefrontUpdated",
      store: { id: STORE, name: "Brest Surf", slug: "os-brest-surf", ownerUserId: OWNER },
      themeChanged: true,
    });
    await rejects(
      run("update", { identity: { ...identity, logoUrl: OTHER_LOGO } }, session()),
      "IMAGE_NOT_OWNED",
    );
    await rejects(
      run("update", { identity: { ...identity, description: "<em/>".repeat(300) } }, session()),
      "TEXT_TOO_DEEP",
    );
  });

  // --- Look and images ------------------------------------------------------

  test("an agent uploads a logo and a banner, then sets them with the look", async () => {
    const key = await apiKey();
    const logo = await run(
      "createImageUpload",
      { kind: "logo", contentType: "image/png", size: PNG.byteLength },
      key(),
    );
    assert.match(logo.key, new RegExp(`^uploads-staging/${STORE}/logo/`));
    await storage.put(logo.key, PNG, "image/png");
    const logoDone = await run("completeImageUpload", { kind: "logo", key: logo.key }, key());

    const hero = await run(
      "createImageUpload",
      { kind: "hero", contentType: "image/png", size: PNG.byteLength },
      key(),
    );
    await storage.put(hero.key, PNG, "image/png");
    const heroDone = await run("completeImageUpload", { kind: "hero", key: hero.key }, key());

    const look = await run(
      "updateAppearance",
      {
        primaryColor: "#0A7EA4",
        logoUrl: logoDone.url,
        heroImages: [heroDone.url],
        heroLayout: "split",
      },
      key(),
    );
    assert.equal(look.appearance.logoUrl, logoDone.url);
    assert.deepEqual(look.appearance.heroImages, [heroDone.url]);
    assert.equal(look.appearance.heroLayout, "split");
    assert.equal(look.appearance.mode, "light");
    assert.equal((events.at(-1) as { themeChanged?: boolean }).themeChanged, false);

    const removed = await run("updateAppearance", { logoUrl: null, mode: "dark" }, key());
    assert.equal(removed.appearance.logoUrl, null);
    assert.deepEqual(removed.appearance.heroImages, [heroDone.url]);
    assert.equal((events.at(-1) as { themeChanged?: boolean }).themeChanged, true);

    // Another store's upload is not this store's image.
    await rejects(run("updateAppearance", { logoUrl: OTHER_LOGO }, key()), "IMAGE_NOT_OWNED");
    const other = await apiKey({ storeId: OTHER_STORE });
    await rejects(
      run("completeImageUpload", { kind: "logo", key: logo.key }, other()),
      "UPLOAD_NOT_OWNED",
    );
  });

  test("on RPC, a storefront upload waits in staging; completion publishes the bytes it checked, once", async () => {
    const started = await run(
      "createImageUpload",
      { kind: "hero", contentType: "image/png", size: PNG.byteLength },
      session(),
    );
    assert.match(started.key, new RegExp(`^uploads-staging/${STORE}/logo/[\\w-]{21}\\.png$`));
    await rejects(
      run(
        "updateAppearance",
        { heroImages: [`https://files.louez.test/${started.key}`] },
        session(),
      ),
      "IMAGE_NOT_OWNED",
    );

    await storage.put(started.key, PNG, "image/png");
    const image = started.key.slice("uploads-staging/".length).replace(/\.png$/, "-hero.png");
    const completed = await run(
      "completeImageUpload",
      { kind: "hero", key: started.key },
      session(),
    );
    assert.deepEqual(completed, {
      key: image,
      url: `https://files.louez.test/${image}`,
      contentType: "image/png",
      size: PNG.byteLength,
    });
    assert.deepEqual(storage.content(image), {
      bytes: PNG,
      contentType: "image/png",
      public: true,
    });
    assert.equal(storage.objects.has(started.key), false, "the staging file went");

    // Sent again through the upload URL: completing again answers the same image.
    await storage.put(started.key, new TextEncoder().encode("<html></html>"), "image/png");
    assert.deepEqual(
      await run("completeImageUpload", { kind: "hero", key: started.key }, session()),
      completed,
    );
    assert.deepEqual(storage.objects.get(image)?.bytes, PNG);
  });

  const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

  test("an agent sends a logo in the call and a banner by URL, then sets them with the look", async () => {
    const key = await apiKey();
    const logo = await run(
      "uploadImage",
      { kind: "logo", contentBase64: `data:image/png;base64,${base64(PNG)}` },
      key(),
    );
    assert.match(logo.key, new RegExp(`^${STORE}/logo/[\\w-]{21}\\.png$`));

    imageFetch.serve({ "https://cdn.example.org/banner.png": () => new Response(PNG) });
    const hero = await run(
      "uploadImage",
      { kind: "hero", imageUrl: "https://cdn.example.org/banner.png" },
      key(),
    );
    assert.match(hero.key, new RegExp(`^${STORE}/logo/`));

    const look = await run(
      "updateAppearance",
      { logoUrl: logo.url, darkLogoUrl: logo.url, faviconUrl: logo.url, heroImages: [hero.url] },
      key(),
    );
    assert.equal(look.appearance.logoUrl, logo.url);
    assert.equal(look.appearance.faviconUrl, logo.url);
    assert.deepEqual(look.appearance.heroImages, [hero.url]);
  });

  test("a storefront image is refused past its kind's limit, as another type, or from another place", async () => {
    const key = await apiKey();
    const before = storage.objects.size;

    // A logo is 2 MB at most, in the call or by URL.
    const inline = await rejects(
      run(
        "uploadImage",
        { kind: "logo", contentBase64: "A".repeat(((2 * 1024 * 1024) / 3) * 4 + 4) },
        key(),
      ),
      "UPLOAD_TOO_LARGE",
    );
    assert.equal(inline.data.details?.maxSize, 2 * 1024 * 1024);
    imageFetch.serve({
      "https://cdn.example.org/big-logo.png": () =>
        new Response(new Uint8Array(2 * 1024 * 1024 + 1), {
          headers: { "content-length": String(2 * 1024 * 1024 + 1) },
        }),
      "https://cdn.example.org/to-private.png": () =>
        new Response(null, { status: 302, headers: { location: "https://router.internal/" } }),
    });
    await rejects(
      run("uploadImage", { kind: "logo", imageUrl: "https://cdn.example.org/big-logo.png" }, key()),
      "UPLOAD_TOO_LARGE",
    );
    for (const imageUrl of [
      "https://192.168.1.1/logo.png",
      "https://cdn.example.org/to-private.png",
    ]) {
      await rejects(
        run("uploadImage", { kind: "hero", imageUrl }, key()),
        "UPLOAD_URL_UNREACHABLE",
      );
    }
    await rejects(
      run(
        "uploadImage",
        {
          kind: "logo",
          contentBase64: base64(new TextEncoder().encode("GIF89a")),
          contentType: "image/png",
        },
        key(),
      ),
      "UPLOAD_CONTENT_INVALID",
    );
    assert.equal(storage.objects.size, before, "nothing stored");

    const other = await apiKey({ storeId: OTHER_STORE });
    const theirs = await run("uploadImage", { kind: "logo", contentBase64: base64(PNG) }, other());
    assert.ok(theirs.key.startsWith(`${OTHER_STORE}/logo/`));
    await rejects(run("updateAppearance", { logoUrl: theirs.url }, key()), "IMAGE_NOT_OWNED");

    const readOnly = await apiKey({ permissions: { ...onlineStoreWrite, online_store: "read" } });
    await rejects(
      run("uploadImage", { kind: "logo", contentBase64: base64(PNG) }, readOnly()),
      "PERMISSION_DENIED",
    );
  });
});

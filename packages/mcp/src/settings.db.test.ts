import assert from "node:assert/strict";
import { after, before, describe, mock, test } from "node:test";

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

import { createMemoryStorage } from "@louez/api/platform/memory-storage";
import { createTestNewStores } from "@louez/api/platform/test-new-stores";
import { createTestUrls, TEST_APP_URL } from "@louez/api/platform/test-urls";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { apiDependencyUrl } from "./testing/cjs-named-exports";

mock.module(apiDependencyUrl("@louez/auth"), {
  namedExports: { auth: {}, authInstance: { api: { getSession: async () => null } } },
});

// The settings tools, through the app's real router and the real MCP and
// OpenAPI handlers: the settings bundle, and a confirmation an agent goes
// through.

const OWNER = "sx_owner_user_000001";
const MEMBER = "sx_member_user_00001";
const STORE = "sx_store_a_000000001";

type ToolResult = Awaited<ReturnType<Client["callTool"]>>;
type Json = Record<string, unknown>;

describe("settings tools (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let apiKeys: typeof import("@louez/api/services");
  let exposure: import("@louez/api/platform/exposure").Exposure;
  let openApi: (
    method: string,
    path: string,
    body: object | null,
    headers: Record<string, string>,
  ) => Promise<Response>;
  let mcpCall: (authorization: string, name: string, args: object) => Promise<ToolResult>;
  let mcpTools: (authorization: string) => Promise<string[]>;
  let mcpInstructions: (authorization: string) => Promise<string>;

  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    runReservationEffects: async () => {},
    insurance: { createContract: async () => null, cancelContract: async () => {} },
    newStores: createTestNewStores(),
    dispatchEffects: () => {},
    storage: createMemoryStorage(),
    urls: createTestUrls(),
    afterCommit: () => {},
  };

  before(async () => {
    database = await createTestDatabase("api_settings_tools");
    louezDb = await import("@louez/db");
    apiKeys = await import("@louez/api/services");
    const { appRouter } = await import("@louez/api/router");
    const { createExposure } = await import("@louez/api/platform/exposure");
    const { createOpenApiHandler, handleOpenApiRequest } =
      await import("@louez/api/platform/openapi");
    const { handleMcpRequest } = await import("./transports/http");
    exposure = createExposure(appRouter);

    const openApiHandler = createOpenApiHandler(exposure.router);
    openApi = async (method, path, body, headers) =>
      (await handleOpenApiRequest(
        openApiHandler,
        new Request(
          `http://louez.test/api/v1${path}`,
          body
            ? {
                method,
                headers: { "content-type": "application/json", ...headers },
                body: JSON.stringify(body),
              }
            : { method, headers },
        ),
        { ports },
      )) ?? new Response(null, { status: 404 });

    const httpOptions = {
      ports,
      procedures: exposure.procedures,
    };
    const connect = async (authorization: string) => {
      const mcp = new Client({ name: "test", version: "0.0.0" });
      await mcp.connect(
        new StreamableHTTPClientTransport(new URL("http://louez.test/api/mcp"), {
          requestInit: { headers: { authorization } },
          fetch: (url, init) => handleMcpRequest(new Request(url, init), httpOptions),
        }),
      );
      return mcp;
    };
    mcpCall = async (authorization, name, args) => {
      const mcp = await connect(authorization);
      try {
        return await mcp.callTool({ name, arguments: args as Json });
      } finally {
        await mcp.close();
      }
    };
    mcpTools = async (authorization) => {
      const mcp = await connect(authorization);
      try {
        return (await mcp.listTools()).tools.map((tool) => tool.name);
      } finally {
        await mcp.close();
      }
    };
    mcpInstructions = async (authorization) => {
      const mcp = await connect(authorization);
      try {
        return mcp.getInstructions() ?? "";
      } finally {
        await mcp.close();
      }
    };

    await louezDb.db.insert(louezDb.users).values([
      { id: OWNER, email: "owner@sx.test" },
      { id: MEMBER, email: "member@sx.test" },
    ]);
    await louezDb.db.insert(louezDb.stores).values({
      id: STORE,
      userId: OWNER,
      name: "Brest Surf",
      slug: "sx-brest-surf",
      latitude: "48.3904000",
      longitude: "-4.4861000",
    });
    await louezDb.db.insert(louezDb.storeMembers).values([
      { storeId: STORE, userId: OWNER, role: "owner" },
      { storeId: STORE, userId: MEMBER, role: "member" },
    ]);
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  type Permissions = Parameters<typeof apiKeys.createApiKey>[0]["permissions"];
  const readOnly: Permissions = {
    reservations: "read",
    products: "read",
    customers: "read",
    categories: "read",
    payments: "read",
    analytics: "read",
    settings: "read",
  };

  async function key(
    permissions: Permissions = { ...readOnly, settings: "write", online_store: "write" },
    userId = OWNER,
  ) {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId,
      name: "Settings agent",
      permissions,
    });
    return `Bearer ${created.key}`;
  }

  const output = (result: ToolResult) => {
    assert.notEqual(result.isError, true, JSON.stringify(result.content));
    return result.structuredContent as Json;
  };
  const toolError = (result: ToolResult) =>
    (result.structuredContent as { error?: { code?: string } } | undefined)?.error;
  const tokenOf = (result: ToolResult) => {
    const error = toolError(result) as { code?: string; details?: { confirmationToken?: string } };
    assert.equal(error?.code, "CONFIRMATION_REQUIRED", JSON.stringify(result.content));
    return error.details?.confirmationToken ?? "";
  };

  test("an upload through its URL waits in staging, then the bytes checked are published, on OpenAPI and MCP", async () => {
    const authorization = await key();
    const storage = ports.storage;
    const png = (fill: number) =>
      Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, fill, fill, fill, fill]);
    const transports = {
      openApi: {
        start: async () =>
          (await (
            await openApi(
              "POST",
              "/online-store/image-uploads",
              { kind: "logo", contentType: "image/png", size: 12 },
              { authorization },
            )
          ).json()) as Json,
        complete: async (key: string) =>
          (await (
            await openApi(
              "POST",
              "/online-store/image-uploads/complete",
              { kind: "logo", key },
              { authorization },
            )
          ).json()) as Json,
      },
      mcp: {
        start: async () =>
          output(
            await mcpCall(authorization, "online_store_create_image_upload", {
              kind: "logo",
              contentType: "image/png",
              size: 12,
            }),
          ),
        complete: async (key: string) =>
          output(
            await mcpCall(authorization, "online_store_complete_image_upload", {
              kind: "logo",
              key,
            }),
          ),
      },
    };
    for (const [name, transport] of Object.entries(transports)) {
      const staged = String((await transport.start()).key);
      assert.match(staged, new RegExp(`^uploads-staging/${STORE}/logo/[\\w-]{21}\\.png$`), name);
      const checked = png(1);
      await storage.put(staged, checked, "image/png");
      const image = staged.slice("uploads-staging/".length).replace(/\.png$/, "-logo.png");
      const completed = await transport.complete(staged);
      assert.deepEqual(
        completed,
        {
          key: image,
          url: `https://files.louez.test/${image}`,
          contentType: "image/png",
          size: 12,
        },
        name,
      );
      assert.deepEqual(
        storage.content(image),
        { bytes: checked, contentType: "image/png", public: true },
        name,
      );
      assert.equal(storage.objects.has(staged), false, `${name}: the staging file went`);

      // Sent again through the upload URL: the same answer, the same image.
      await storage.put(staged, png(2), "image/png");
      assert.deepEqual(await transport.complete(staged), completed, name);
      assert.deepEqual(storage.objects.get(image)?.bytes, checked, name);
    }
  });

  test("every settings tool is in the settings bundle", async () => {
    const settings = exposure.procedures.filter((entry) =>
      entry.path.startsWith("dashboard.settings."),
    );
    assert.deepEqual(settings.map((entry) => entry.meta.mcp.name).sort(), [
      "settings_create_location",
      "settings_get",
      "settings_get_legal_profile",
      "settings_search_company_registry",
      "settings_set_location_active",
      "settings_update_business_hours",
      "settings_update_company",
      "settings_update_delivery",
      "settings_update_legal",
      "settings_update_legal_profile",
      "settings_update_location",
      "settings_update_payment_instructions",
      "settings_update_reservation_list",
      "settings_update_reservation_rules",
      "settings_update_store_info",
      "settings_update_taxes",
    ]);
    assert.deepEqual([...new Set(settings.map((entry) => entry.meta.mcp.bundle))], ["settings"]);
    const onlineStore = exposure.procedures.filter((entry) =>
      entry.path.startsWith("dashboard.onlineStore."),
    );
    assert.deepEqual(onlineStore.map((entry) => entry.meta.mcp.name).sort(), [
      "online_store_check_slug_availability",
      "online_store_complete_image_upload",
      "online_store_create_image_upload",
      "online_store_update",
      "online_store_update_appearance",
      "online_store_update_slug",
      "online_store_upload_image",
    ]);
    assert.deepEqual([...new Set(onlineStore.map((entry) => entry.meta.mcp.bundle))], ["settings"]);

    // The instructions let the agent draft the legal texts, with the user's
    // agreement; the tool's description only says what it saves.
    const instructions = await mcpInstructions(await key());
    assert.match(instructions, /you may draft the terms and the legal notice/);
    assert.match(instructions, /show the draft to the user and save it with settings_update_legal/);

    const writer = await mcpTools(await key());
    for (const entry of [...settings, ...onlineStore]) {
      assert.ok(writer.includes(entry.meta.mcp.name), entry.meta.mcp.name);
    }

    const reader = await mcpTools(await key(readOnly));
    assert.ok(reader.includes("settings_get"));
    assert.ok(!reader.includes("settings_update_taxes"), "a read-only key does not see writes");
  });

  test("the store info and legal texts save, and a key or a member without the right is refused", async () => {
    const authorization = await key();
    const info = output(
      await mcpCall(authorization, "settings_update_store_info", {
        name: "Brest Surf School",
        email: "hello@sx.test",
        description: "Boards and wetsuits.",
      }),
    );
    assert.equal((info.store as Json).name, "Brest Surf School");
    const legal = output(
      await mcpCall(authorization, "settings_update_legal", {
        cgv: "<p>Terms</p><script>x()</script>",
        legalNotice: "Brest Surf SAS",
        includeCgvInContract: true,
      }),
    );
    // The HTML is sanitised: the script tag is gone.
    const texts = legal.legal as Json;
    assert.doesNotMatch(String(texts.cgv), /<script/);
    assert.match(String(texts.cgv), /^<p>Terms<\/p>/);
    assert.equal(texts.legalNotice, "<p>Brest Surf SAS</p>");
    assert.equal(texts.includeCgvInContract, true);
    const settings = output(await mcpCall(authorization, "settings_get", {}));
    assert.equal((settings.store as Json).email, "hello@sx.test");
    // The legal texts as a summary: no text unless asked.
    const summary = settings.legal as { cgv: Json; textsIncluded: boolean };
    assert.equal(summary.cgv.set, true);
    assert.equal(summary.cgv.text, undefined);
    assert.equal(summary.textsIncluded, false);
    assert.equal(
      (settings.links as Json).dashboard,
      `${TEST_APP_URL}/dashboard/settings/company?store=${STORE}`,
    );

    const denied = await mcpCall(await key(readOnly), "settings_update_store_info", { name: "No" });
    assert.equal(toolError(denied)?.code, "PERMISSION_DENIED");
    // The dashboard lets only the owner change the store's settings; so does a member's key.
    const member = await key(undefined, MEMBER);
    const memberDenied = await mcpCall(member, "settings_update_store_info", {
      phone: "+41 22 345 67 89",
    });
    assert.equal(toolError(memberDenied)?.code, "PERMISSION_DENIED");
    assert.notEqual((await mcpCall(member, "settings_get", {})).isError, true);
  });

  test("the reservation table's columns: the same on MCP and OpenAPI, the rest of the settings kept", async () => {
    const { eq } = await import("drizzle-orm");
    const others = {
      reservationMode: "request",
      advanceNoticeMinutes: 0,
      currency: "EUR",
      timezone: "Europe/Paris",
      minRentalMinutes: 60,
    } as const;
    await louezDb.db
      .update(louezDb.stores)
      .set({ settings: others })
      .where(eq(louezDb.stores.id, STORE));
    const stored = async () =>
      (
        await louezDb.db
          .select({ settings: louezDb.stores.settings })
          .from(louezDb.stores)
          .where(eq(louezDb.stores.id, STORE))
      )[0]?.settings;
    const authorization = await key();

    const viaMcp = output(
      await mcpCall(authorization, "settings_update_reservation_list", {
        columns: [
          { id: "paymentStatus", visible: true },
          { id: "customer", visible: true },
          { id: "number", visible: false },
        ],
      }),
    );
    const columns = (viaMcp.reservationList as { columns: Json[] }).columns;
    assert.deepEqual(columns.slice(0, 3), [
      { id: "paymentStatus", visible: true },
      { id: "customer", visible: true },
      { id: "number", visible: false },
    ]);
    assert.equal(columns.length, 8, "the columns left out follow");
    assert.equal(
      (viaMcp.links as Json).dashboard,
      `${TEST_APP_URL}/dashboard/reservations?view=list&display=table&store=${STORE}`,
    );
    const { reservationList, ...kept } = (await stored()) ?? {};
    assert.deepEqual(kept, others);
    assert.deepEqual(reservationList, viaMcp.reservationList);
    assert.deepEqual(
      output(await mcpCall(authorization, "settings_get", {})).reservationList,
      viaMcp.reservationList,
    );

    // OpenAPI writes and reads the same.
    const patched = await openApi(
      "PATCH",
      "/settings/reservation-list",
      { columns: [{ id: "items", visible: true }] },
      { authorization },
    );
    assert.equal(patched.status, 200);
    const viaRest = (await patched.json()) as { reservationList: { columns: Json[] } };
    assert.deepEqual(viaRest.reservationList.columns[0], { id: "items", visible: true });
    const read = (await (await openApi("GET", "/settings", null, { authorization })).json()) as {
      reservationList: unknown;
    };
    assert.deepEqual(read.reservationList, viaRest.reservationList);

    // Checked strictly on both; refused, nothing changes.
    for (const body of [
      { columns: [{ id: "margin", visible: true }] },
      { columns: [{ id: "items", visible: true }], width: "wide" },
      {
        columns: [
          { id: "status", visible: true },
          { id: "status", visible: true },
        ],
      },
    ]) {
      const refused = await openApi("PATCH", "/settings/reservation-list", body, {
        authorization,
      });
      assert.equal(refused.status, 400, JSON.stringify(body));
      const viaTool = await mcpCall(authorization, "settings_update_reservation_list", body);
      assert.equal(viaTool.isError, true, JSON.stringify(body));
    }
    assert.deepEqual((await stored())?.reservationList, viaRest.reservationList);

    // A read-only key and a member's key are refused, on both.
    const update = { columns: [{ id: "status", visible: true }] };
    for (const refusedKey of [await key(readOnly), await key(undefined, MEMBER)]) {
      const denied = await mcpCall(refusedKey, "settings_update_reservation_list", update);
      assert.equal(toolError(denied)?.code, "PERMISSION_DENIED");
      const rest = await openApi("PATCH", "/settings/reservation-list", update, {
        authorization: refusedKey,
      });
      assert.equal(rest.status, 403);
    }
  });

  test("an agent fills the legal identity in two calls: the registry, then the profile", async () => {
    const realFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            results: [
              {
                siren: "123456789",
                nom_raison_sociale: "BREST SURF",
                nature_juridique: "5710",
                etat_administratif: "A",
                siege: {
                  siret: "12345678900012",
                  numero_voie: "2",
                  type_voie: "QUAI",
                  libelle_voie: "DE LA DOUANE",
                  code_postal: "29200",
                  libelle_commune: "BREST",
                },
              },
            ],
          }),
          { headers: { "content-type": "application/json" } },
        )) as typeof fetch;
      const authorization = await key();
      const found = output(
        await mcpCall(authorization, "settings_search_company_registry", { query: "brest surf" }),
      );
      const [company] = found.results as Array<Record<string, string>>;
      assert.ok(company);
      const saved = output(
        await mcpCall(authorization, "settings_update_legal_profile", {
          legalName: company.legalName,
          legalForm: company.legalForm,
          companyNumber: company.siren,
          siret: company.siret,
          vatNumber: company.vatNumber,
          registeredAddress: company.address,
          registeredPostalCode: company.postalCode,
          registeredCity: company.city,
        }),
      );
      assert.equal((saved.profile as Json).legalForm, "SAS");
      const read = output(await mcpCall(authorization, "settings_get_legal_profile", {}));
      assert.equal((read.profile as Json).companyNumber, "123456789");
      const rest = await openApi("GET", "/settings/legal-profile", null, { authorization });
      assert.equal(rest.status, 200);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("an agent reads and sets the distance offered on each delivery leg", async () => {
    const authorization = await key();
    const deliveryOf = async () =>
      output(await mcpCall(authorization, "settings_get", {})).delivery as Json;
    assert.equal((await deliveryOf()).freeDistance, null);

    const change = { freeDistance: "10" };
    const first = await mcpCall(authorization, "settings_update_delivery", change);
    const done = output(
      await mcpCall(authorization, "settings_update_delivery", {
        ...change,
        confirmationToken: tokenOf(first),
      }),
    );
    assert.equal((done.delivery as Json).freeDistance, "10.00");
    assert.equal((await deliveryOf()).freeDistance, "10.00");
  });

  test("an agent confirms a tax change on MCP; OpenAPI serves the REST paths", async () => {
    const authorization = await key();
    const first = await mcpCall(authorization, "settings_update_taxes", {
      enabled: true,
      defaultRate: 20,
      displayMode: "inclusive",
    });
    const token = tokenOf(first);
    const done = output(
      await mcpCall(authorization, "settings_update_taxes", {
        enabled: true,
        defaultRate: 20,
        displayMode: "inclusive",
        confirmationToken: token,
      }),
    );
    assert.equal((done.taxes as Json).enabled, true);

    const read = await openApi("GET", "/settings", null, { authorization });
    assert.equal(read.status, 200);
    const body = (await read.json()) as { taxes: Json; legal: { textsIncluded: boolean } };
    assert.equal(body.taxes.defaultRate, 20);
    assert.equal(body.legal.textsIncluded, false);
    const withTexts = await openApi("GET", "/settings?includeLegalTexts=true", null, {
      authorization,
    });
    assert.equal(
      ((await withTexts.json()) as { legal: { textsIncluded: boolean } }).legal.textsIncluded,
      true,
    );

    const created = await openApi(
      "POST",
      "/settings/locations",
      { name: "Moulin Blanc", address: "Rue du Moulin Blanc" },
      { authorization },
    );
    assert.equal(created.status, 200);
    const location = (await created.json()) as { id: string };
    const hidden = await openApi(
      "POST",
      `/settings/locations/${location.id}/active`,
      { isActive: false },
      { authorization },
    );
    assert.equal(((await hidden.json()) as { isActive: boolean }).isActive, false);
    const hours = await openApi(
      "PATCH",
      "/settings/business-hours",
      { schedule: { saturday: { isOpen: false, ranges: [] } } },
      { authorization },
    );
    assert.equal(hours.status, 200);
  });

  test("an agent moves the store to Los Angeles: dates without an offset are read there", async () => {
    const authorization = await key({
      ...readOnly,
      settings: "write",
      products: "write",
    });
    type Zones = {
      mainTimezone: string;
      timezones: Array<{ timezone: string; territory: string }>;
    };

    // The zones to choose from: the country's own, then its territories'.
    const american = output(
      await mcpCall(authorization, "stores_list_timezones", { country: "US" }),
    ) as unknown as Zones;
    assert.equal(american.mainTimezone, "America/New_York");
    assert.ok(american.timezones.some((zone) => zone.timezone === "America/Los_Angeles"));
    const french = await openApi("GET", "/stores/timezones?country=FR", null, { authorization });
    assert.equal(french.status, 200, await french.clone().text());
    const { mainTimezone, timezones } = (await french.json()) as Zones;
    assert.equal(mainTimezone, "Europe/Paris");
    assert.equal(timezones.find((zone) => zone.territory === "RE")?.timezone, "Indian/Reunion");

    // Another country's zone: one code, on both transports.
    const foreign = { country: "US", timezone: "Europe/Paris" };
    assert.equal(
      toolError(await mcpCall(authorization, "settings_update_company", foreign))?.code,
      "TIMEZONE_NOT_IN_COUNTRY",
    );
    const refused = await openApi("PATCH", "/settings/company", foreign, { authorization });
    assert.equal(refused.status, 400);
    assert.match(await refused.text(), /TIMEZONE_NOT_IN_COUNTRY/);

    const move = { country: "US", timezone: "America/Los_Angeles" };
    const asked = await mcpCall(authorization, "settings_update_company", move);
    const moved = output(
      await mcpCall(authorization, "settings_update_company", {
        ...move,
        confirmationToken: tokenOf(asked),
      }),
    );
    assert.equal((moved.company as Json).timezone, "America/Los_Angeles");
    const read = await openApi("GET", "/settings", null, { authorization });
    assert.equal(
      ((await read.json()) as { company: Json }).company.timezone,
      "America/Los_Angeles",
    );

    // Out for repair from 9:00 on the store's clock.
    const product = output(
      await mcpCall(authorization, "products_create", {
        name: "Longboard",
        price: "40",
        trackUnits: true,
        units: [{ identifier: "LB-1" }],
      }),
    );
    const [unit] = product.units as Json[];
    const declared = output(
      await mcpCall(authorization, "products_declare_downtime", {
        unitId: unit?.id,
        reason: "repair",
        startsAt: "2030-06-02T09:00:00",
      }),
    );
    const downtime = await louezDb.db.query.productUnitDowntimes.findFirst({
      where: (row, { eq }) => eq(row.id, String(declared.downtimeId)),
    });
    assert.equal(downtime?.startsAt.toISOString(), "2030-06-02T16:00:00.000Z");

    // The calendar of June 2 and 3, midnight to midnight in Los Angeles.
    const rental = (id: string, start: string, end: string) => ({
      id,
      storeId: STORE,
      customerId: "customer",
      number: id.slice(0, 5),
      status: "confirmed" as const,
      startDate: new Date(start),
      endDate: new Date(end),
      subtotalAmount: "40.00",
      depositAmount: "0.00",
      totalAmount: "40.00",
    });
    await louezDb.db.insert(louezDb.reservations).values([
      // Back on June 1 at 23:00 there, already June 2 in UTC.
      rental("sx_01_before_00000001", "2030-06-01T17:00:00Z", "2030-06-02T06:00:00Z"),
      // Out on June 3 at 18:00 there, already June 4 in UTC.
      rental("sx_02_evening_0000001", "2030-06-04T01:00:00Z", "2030-06-05T01:00:00Z"),
    ]);
    const window = { from: "2030-06-02", to: "2030-06-04" };
    const ids = (body: Json) => (body.items as Json[]).map((item) => item.id);
    assert.deepEqual(
      ids(output(await mcpCall(authorization, "reservations_list_calendar_period", window))),
      ["sx_02_evening_0000001"],
    );
    const calendar = await openApi(
      "GET",
      `/reservations/calendar?from=${window.from}&to=${window.to}`,
      null,
      { authorization },
    );
    assert.equal(calendar.status, 200, await calendar.clone().text());
    assert.deepEqual(ids((await calendar.json()) as Json), ["sx_02_evening_0000001"]);
  });

  test("a store in miles: its fee and maximum keep their unit on MCP and OpenAPI, and nothing in km is taken", async () => {
    const authorization = await key();
    // The 10 km offered above are not 10 miles: the store says how many it offers.
    const unsaid = {
      enabled: true,
      distanceUnit: "mi",
      pricePerDistanceUnit: "2.00",
      maximumDistance: 10,
    };
    const refused = await mcpCall(authorization, "settings_update_delivery", unsaid);
    assert.equal(toolError(refused)?.code, "DISTANCE_TERMS_REQUIRED");
    const terms = { ...unsaid, freeDistance: "6" };
    const confirmationToken = tokenOf(
      await mcpCall(authorization, "settings_update_delivery", terms),
    );
    output(
      await mcpCall(authorization, "settings_update_delivery", { ...terms, confirmationToken }),
    );

    const fromMcp = output(await mcpCall(authorization, "settings_get", {}));
    const fromRest = (await (
      await openApi("GET", "/settings", null, { authorization })
    ).json()) as Json;
    for (const settings of [fromMcp, fromRest]) {
      const delivery = settings.delivery as Json;
      assert.equal(delivery.distanceUnit, "mi");
      assert.equal(delivery.pricePerDistanceUnit, "2.00");
      assert.equal(delivery.maximumDistance, 10);
      assert.equal(delivery.freeDistance, "6.00");
      assert.equal(delivery.pricePerKm, null);
      assert.equal(delivery.maximumDistanceKm, null);
    }

    const onMcp = await mcpCall(authorization, "settings_update_delivery", { pricePerKm: "1.50" });
    assert.equal(toolError(onMcp)?.code, "DISTANCE_UNIT_MISMATCH");
    const onRest = await openApi(
      "PATCH",
      "/settings/delivery",
      { maximumDistanceKm: 20 },
      { authorization },
    );
    assert.equal(onRest.status, 400);
    assert.match(await onRest.text(), /DISTANCE_UNIT_MISMATCH/);
  });
});

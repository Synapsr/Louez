import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import type { Client as McpClient } from "@modelcontextprotocol/client";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/client/validators/ajv";

import { openAiProfileProblem } from "./testing/openai-profile";

// What the Claude connectors directory and ChatGPT's app review check on every
// listed tool: a name of 64 characters at most, a title, a description, the
// three hints as explicit booleans, and, for ChatGPT, the OAuth scheme in
// `_meta` and the profile tool. Built without the database: listing a tool and
// a call refused before it runs read none.

// The app's router loads @louez/auth, which reads the database URL. Nothing connects.
process.env.DATABASE_URL ??= "mysql://unused:unused@127.0.0.1:1/unused";

const RESOURCE_METADATA = "https://app.louez.test/.well-known/oauth-protected-resource/api/mcp";

/** The hand-written tools, which predate the bridge: each must pass too. */
const LEGACY_TOOLS = [
  "check_availability",
  "create_customer",
  "get_customer",
  "list_customers",
  "list_payments",
  "update_customer",
];

type ListedTool = Awaited<ReturnType<McpClient["listTools"]>>["tools"][number];

describe("MCP directory conformance", () => {
  let tools: ListedTool[];
  let instructions: string;
  let client: McpClient;
  let serverInfo: ReturnType<McpClient["getServerVersion"]>;

  before(async () => {
    const { Client, InMemoryTransport } = await import("@modelcontextprotocol/client");
    const { appRouter } = await import("@louez/api/router");
    const { createExposure } = await import("@louez/api/platform/exposure");
    const { createMcpServer } = await import("./server");
    const { testRequestContext } = await import("./testing/request-context");
    const { addTool } = await import("./tool-registry");
    const { errorResult } = await import("./utils/errors");
    const { platformErrors } = await import("@louez/api/platform/errors");

    // An owner's OAuth grant with write rights on all their stores, every
    // bundle shown, lists every tool, stores_create included.
    const write = "write" as const;
    const key = testRequestContext({
      storeId: "store_conformance",
      userId: "user_conformance",
      permissions: {
        reservations: write,
        products: write,
        customers: write,
        categories: write,
        payments: write,
        analytics: "read",
        settings: write,
        online_store: write,
        integrations: write,
        team: write,
        billing: write,
      },
    });
    const ctx = {
      ...key,
      actor: {
        ...key.actor,
        credential: {
          ...key.actor.credential,
          kind: "oauth" as const,
          storeId: null,
          stores: null,
          scopes: { ...key.actor.credential.scopes!, stores: write },
        },
      },
      storeArgument: true,
      resourceMetadataUrl: RESOURCE_METADATA,
    };
    const server = createMcpServer(ctx, createExposure(appRouter).procedures);
    // A call whose token expired after the request's check.
    addTool(server, ctx, {
      name: "test_expired_token",
      title: "Expired Token",
      description: "Answers as a call whose access token expired.",
      inputSchema: { type: "object" },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      listed: false,
      call: async () => errorResult("test_expired_token", platformErrors.unauthenticated()),
    });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    client = new Client({ name: "conformance", version: "0.0.0" });
    await client.connect(clientTransport);
    tools = (await client.listTools()).tools;
    instructions = client.getInstructions() ?? "";
    serverInfo = client.getServerVersion();
  });

  test("lists the procedures and every hand-written tool", () => {
    const names = new Set(tools.map((tool) => tool.name));
    assert.ok(tools.length > 80, `only ${tools.length} tools listed`);
    for (const name of LEGACY_TOOLS) assert.ok(names.has(name), `${name} is listed`);
    assert.ok(names.has("account_get_profile"));
  });

  test("every callable tool is listed: no former name is served", async () => {
    // The names tools had before the bridge, once served as hidden aliases,
    // and return_deposit, now record_deposit_return: a directory may read an
    // operation it cannot see as unreviewed.
    for (const name of [
      "archive_product",
      "calendar_overdue",
      "calendar_upcoming",
      "create_category",
      "create_product",
      "delete_category",
      "get_product",
      "get_reservation",
      "get_reservation_poll",
      "get_store_settings",
      "list_categories",
      "list_products",
      "list_reservations",
      "return_deposit",
      "update_category",
      "update_product",
      "update_reservation_notes",
      "update_reservation_status",
      "update_store_info",
      "update_store_legal",
    ]) {
      await assert.rejects(client.callTool({ name, arguments: {} }), /not found/, name);
    }
  });

  test("no tool signs in the customer's place: a link hands them the document", () => {
    const signing = tools
      .map((tool) => tool.name)
      .filter((name) => /(^|_)(sign|signs|signed|signing|signature)(_|$)/.test(name))
      .sort();
    assert.deepEqual(signing, [
      "reservations_create_signing_link",
      "reservations_get_signed_document",
      "reservations_get_signing_link",
      "reservations_revoke_signing_link",
    ]);
  });

  test("every listed tool has a name, a title, a description and the three hints", () => {
    const problems: string[] = [];
    for (const tool of tools) {
      if (!/^[a-z][a-z0-9_]*$/.test(tool.name) || tool.name.length > 64) {
        problems.push(`${tool.name}: name`);
      }
      if (!tool.title?.trim()) problems.push(`${tool.name}: no title`);
      if (!tool.description?.trim()) problems.push(`${tool.name}: no description`);
      for (const hint of ["readOnlyHint", "destructiveHint", "openWorldHint"] as const) {
        if (typeof tool.annotations?.[hint] !== "boolean") {
          problems.push(`${tool.name}: ${hint} is not an explicit boolean`);
        }
      }
      if (tool.annotations?.readOnlyHint && tool.annotations.destructiveHint) {
        problems.push(`${tool.name}: read-only and destructive`);
      }
    }
    assert.deepEqual(problems, []);
  });

  test("every parameter of every listed tool has a type", () => {
    // The Claude directory flags a parameter whose schema has no `type`, such
    // as a bare `const` from z.literal(). A union is typed through its branches.
    const typed = (schema: Record<string, unknown>): boolean => {
      if (typeof schema.type === "string" || Array.isArray(schema.type)) return true;
      const branches = (schema.anyOf ?? schema.oneOf) as Record<string, unknown>[] | undefined;
      return Array.isArray(branches) && branches.length > 0 && branches.every(typed);
    };
    const problems: string[] = [];
    for (const tool of tools) {
      const properties = (tool.inputSchema.properties ?? {}) as Record<
        string,
        Record<string, unknown>
      >;
      for (const [name, schema] of Object.entries(properties)) {
        if (!typed(schema)) problems.push(`${tool.name}.${name}`);
      }
    }
    assert.deepEqual(problems, []);
  });

  test("no description tells the model what to call or do", () => {
    // Imperatives the Claude directory refuses in a description: an order of
    // calls ("list them first", "then call"), a call to another tool or to
    // itself again, or a rule for the model. What a tool takes, returns and
    // refuses, and the first call's CONFIRMATION_REQUIRED, are facts.
    const IMPERATIVES = [
      /\b(?:call|use|run|invoke|check|list|read|fetch|look|upload|ask)\b[^.;:()]*\bfirst\b(?! call)/i,
      /\bthen\s+(?:call|use|send|pass|set|list|check|read|ask|show|tell|upload|poll|save)\b/i,
      /\b(?:call|use|invoke|try|poll)\s+(?:this tool|it again|again|[a-z]+_[a-z_]+)\b/i,
      /\b(?:do not|don't|you must|you should|make sure|never (?:open|ask|build|guess|call|use))\b/i,
      /\b(?:show|give|tell) (?:it|this|them) to the user\b/i,
    ];
    const hits = tools.flatMap((tool) =>
      IMPERATIVES.flatMap((pattern) => {
        const match = pattern.exec(tool.description ?? "");
        return match ? [`${tool.name}: "${match[0]}"`] : [];
      }),
    );
    assert.deepEqual(hits, []);
  });

  test("every listed tool declares OAuth, and the procedures their output", () => {
    for (const tool of tools) {
      assert.deepEqual(
        tool._meta?.securitySchemes,
        [{ type: "oauth2", scopes: [] }],
        `${tool.name}: securitySchemes`,
      );
    }
    const withoutOutput = tools
      .filter((tool) => !LEGACY_TOOLS.includes(tool.name) && tool.outputSchema?.type !== "object")
      .map((tool) => tool.name);
    assert.deepEqual(withoutOutput, []);
  });

  test("every tool's hints follow what it does, tool by tool", () => {
    // What each listed tool does: read, or what its write does to the data
    // already there (additive, overwrite, delete), then why it reaches outside
    // the user's Louez account: a customer message, a provider (Stripe, the
    // insurer, a registry), or what the public storefront shows.
    const EXPECTED: Record<string, string> = {
      account_get_profile: "read",
      billing_get_status: "read/provider",
      billing_start_card_setup: "overwrite/provider",
      categories_complete_image_upload: "additive/public",
      categories_create: "additive/public",
      categories_create_image_upload: "additive",
      categories_delete: "delete/public",
      categories_get: "read",
      categories_list: "read",
      categories_reorder: "overwrite/public",
      categories_update: "overwrite/public",
      // A new key each time; imageUrl makes Louez download a public image.
      categories_upload_image: "additive/provider",
      handoffs_get: "read",
      handoffs_refresh: "overwrite/provider",
      inbox_acknowledge: "overwrite",
      inbox_list: "read",
      jobs_get: "read",
      online_store_check_slug_availability: "read",
      online_store_complete_image_upload: "additive/public",
      online_store_create_image_upload: "additive",
      online_store_update: "overwrite/public",
      online_store_update_appearance: "overwrite/public",
      online_store_update_slug: "overwrite/public",
      online_store_upload_image: "additive/provider",
      payments_open_stripe_dashboard: "overwrite/provider",
      payments_start_stripe_onboarding: "overwrite/provider",
      payments_sync_stripe_status: "overwrite/provider",
      products_close_downtime: "overwrite/public",
      products_complete_image_upload: "additive/public",
      products_create: "additive/public",
      products_create_image_upload: "additive",
      products_create_seasonal_pricing: "additive/public",
      products_create_variant: "additive/public",
      products_create_variant_value: "overwrite/public",
      products_declare_downtime: "additive/public",
      products_delete: "delete/public",
      products_delete_downtime: "delete/public",
      products_delete_seasonal_pricing: "delete/public",
      products_delete_variant: "delete/public",
      products_delete_variant_value: "delete/public",
      products_duplicate: "additive",
      products_duplicate_seasonal_pricing: "additive/public",
      // The result replaces the photo on the product; it runs on AI providers.
      products_enhance_image: "overwrite/public",
      products_get: "read",
      products_get_activity: "read",
      products_get_reservation_timeline: "read",
      products_get_unit_history: "read",
      products_get_variant_usage: "read",
      products_list: "read",
      products_list_seasonal_pricings: "read",
      products_list_units: "read",
      products_list_variants: "read",
      products_reinstate_unit: "overwrite/public",
      products_remove_image_background: "overwrite/public",
      products_reorder: "overwrite/public",
      products_retire_unit: "overwrite/public",
      products_set_variant_active: "overwrite/public",
      products_update: "overwrite/public",
      products_update_downtime: "overwrite/public",
      products_update_seasonal_pricing: "overwrite/public",
      products_update_status: "overwrite/public",
      products_update_unit_details: "overwrite",
      products_update_variant: "overwrite/public",
      products_update_variant_value: "overwrite/public",
      products_upload_image: "additive/provider",
      products_use_image_version: "overwrite/public",
      products_withdraw_variant: "delete/public",
      reservations_archive: "overwrite",
      reservations_cancel: "overwrite/provider",
      reservations_create_signing_link: "overwrite",
      reservations_get: "read",
      reservations_get_preparation_sheet: "read",
      reservations_get_signed_document: "read",
      reservations_get_signing_link: "read",
      reservations_get_planning_timeline: "read",
      reservations_list: "read",
      reservations_list_archive_years: "read",
      reservations_list_calendar_period: "read",
      reservations_list_overdue: "read",
      reservations_list_upcoming: "read",
      reservations_poll: "read",
      reservations_reopen_inspection: "overwrite",
      reservations_restore: "overwrite",
      reservations_revoke_signing_link: "overwrite",
      reservations_update: "overwrite/customer",
      reservations_update_delivery_fee: "overwrite/customer",
      reservations_update_notes: "overwrite",
      reservations_record_return: "additive/customer",
      reservations_cancel_return: "overwrite",
      reservations_list_returns: "read",
      settings_get_customer_notifications: "read",
      settings_update_customer_notification: "overwrite",
      reservations_set_prepared: "overwrite",
      reservations_create: "additive/customer",
      reservations_update_status: "overwrite/customer",
      search_global: "read",
      // Statistics procedures, under the names they had as hand-written tools.
      get_dashboard_stats: "read",
      get_product_performance: "read",
      get_revenue_report: "read",
      // Liens partenaires: the partners and their statements, read only.
      partners_list: "read",
      partners_get_statement: "read",
      // The payment procedures, under the names they had as hand-written
      // tools. A payment row added; nothing recorded before changes.
      delete_payment: "delete",
      record_deposit_return: "additive",
      // The deposits still owed past the store's deadline, read from the payments.
      payments_list_overdue_deposit_returns: "read",
      record_payment: "additive",
      // A refund given by hand: its own row; the payment it refunds is left as it was.
      record_refund: "additive",
      // A refund through Stripe: its own operation and row; the payment is netted by it.
      refund_payment: "additive",
      get_refund: "read",
      settings_create_location: "additive/public",
      settings_get: "read",
      settings_get_legal_profile: "read",
      settings_search_company_registry: "read/provider",
      settings_set_location_active: "overwrite/public",
      settings_update_business_hours: "overwrite/public",
      settings_update_company: "overwrite/public",
      settings_update_delivery: "overwrite/public",
      settings_update_legal: "overwrite/public",
      settings_update_legal_profile: "overwrite/public",
      settings_update_location: "overwrite/public",
      settings_update_payment_instructions: "overwrite/public",
      // The dashboard's reservations table: the online store never shows it.
      settings_update_reservation_list: "overwrite",
      settings_update_reservation_rules: "overwrite/public",
      settings_update_store_info: "overwrite/public",
      settings_update_taxes: "overwrite/public",
      stores_check_slug_availability: "read",
      stores_create: "additive",
      stores_get_launch_checklist: "read",
      stores_go_live: "overwrite/public",
      stores_list: "read",
      stores_list_timezones: "read",
      team_cancel_invitation: "overwrite",
      team_invite_member: "additive",
      team_list_invitations: "read",
      team_list_members: "read",
      team_remove_member: "delete",
      // The hand-written tools.
      check_availability: "read",
      create_customer: "additive",
      get_customer: "read",
      list_customers: "read",
      list_payments: "read",
      update_customer: "overwrite",
    };
    assert.deepEqual(tools.map((tool) => tool.name).sort(), Object.keys(EXPECTED).sort());
    const wrong = tools.flatMap((tool) => {
      const [effect, reach] = EXPECTED[tool.name].split("/");
      const expected = {
        readOnlyHint: effect === "read",
        destructiveHint: effect === "overwrite" || effect === "delete",
        openWorldHint: reach !== undefined,
      };
      const { readOnlyHint, destructiveHint, openWorldHint } = tool.annotations ?? {};
      const actual = { readOnlyHint, destructiveHint, openWorldHint };
      return JSON.stringify(actual) === JSON.stringify(expected)
        ? []
        : [`${tool.name}: ${JSON.stringify(actual)}`];
    });
    assert.deepEqual(wrong, []);
  });

  test("the profile tool reads the account, with no argument", () => {
    const profile = tools.find((tool) => tool.name === "account_get_profile");
    assert.equal(profile?._meta?.["openai/profile"], true);
    assert.equal(profile?.annotations?.readOnlyHint, true);
    assert.deepEqual(Object.keys(profile?.inputSchema.properties ?? {}), []);
    // Its output schema takes what ChatGPT's profile takes: an account without
    // a name leaves it out, never null.
    const output = profile?.outputSchema as Record<string, unknown> | undefined;
    assert.deepEqual(output?.required, ["id"]);
    const validate = new AjvJsonSchemaValidator().getValidator(output ?? {});
    for (const sample of [{ id: "user_1" }, { id: "user_1", name: "Morgane" }]) {
      assert.equal(validate(sample).valid, true, JSON.stringify(sample));
      assert.equal(openAiProfileProblem(sample), null, JSON.stringify(sample));
    }
    for (const sample of [{ id: "user_1", name: null }, { id: "" }, { id: "user_1", email: 1 }]) {
      assert.equal(validate(sample).valid, false, JSON.stringify(sample));
      assert.notEqual(openAiProfileProblem(sample), null, JSON.stringify(sample));
    }
    const flagged = tools.filter((tool) => tool._meta?.["openai/profile"] === true);
    assert.deepEqual(
      flagged.map((tool) => tool.name),
      ["account_get_profile"],
    );
  });

  test("a call whose token expired asks the client to sign in again", async () => {
    const result = await client.callTool({ name: "test_expired_token", arguments: {} });
    assert.equal(result.isError, true);
    assert.deepEqual(result._meta?.["mcp/www_authenticate"], [
      `Bearer resource_metadata="${RESOURCE_METADATA}", error="invalid_token", error_description="The access token expired or was revoked. Sign in to Louez again."`,
    ]);
    // Any other failure is not fixed by signing in again; a bad argument is
    // structured, as a procedure's is.
    const refused = await client.callTool({
      name: "get_customer",
      arguments: { customerId: 42 },
    });
    assert.equal(refused.isError, true);
    assert.equal(refused._meta?.["mcp/www_authenticate"], undefined);
    assert.match(
      (refused.content as Array<{ text: string }>)[0].text,
      /code: INVALID_ARGUMENT\nretryable: false/,
    );
  });

  test("the server names itself, and its instructions start with the essentials", () => {
    assert.equal(serverInfo?.title, "Louez");
    assert.ok((serverInfo?.icons ?? []).length > 0);
    const essentials = instructions.slice(0, 512);
    assert.match(essentials, /^Louez runs rental stores/);
    assert.match(essentials, /`links`/);
    assert.match(essentials, /CONFIRMATION_REQUIRED/);
    // The approval: its code, the link for the user, how to follow it and carry it out.
    assert.match(
      essentials,
      /APPROVAL_REQUIRED: give approval\.url to the user; retry with approval\.id as confirmationToken only after handoffs_get says approved\./,
    );
  });

  test("the instructions say which actions the user approves on a page, and how one is followed", () => {
    for (const name of [
      "record_payment",
      "record_deposit_return",
      "record_refund",
      "refund_payment",
      "delete_payment",
      "team_remove_member",
      "team_cancel_invitation",
      "settings_update_payment_instructions",
      "allowOverbooking or overrideTurnoverBuffer (reservations_update_status, reservations_create, reservations_update)",
    ]) {
      assert.ok(instructions.includes(name), name);
    }
    assert.match(instructions, /need the user's approval, whatever the connection's setting/);
    assert.match(instructions, /handoffs_get with the approval's id then says where it stands/);
    assert.match(
      instructions,
      /the approval's id as confirmationToken carries the action out, once/,
    );
    // After a refusal: tell the user, stop, and ask again only if they ask.
    assert.match(instructions, /if refused, tell the user nothing was done and stop/);
    assert.match(
      instructions,
      /Request another approval only if the user asks, and respect retryAt/,
    );
    assert.match(instructions, /if completed, do not execute it again\./);
    // The team's removals no longer answer a confirmation.
    assert.doesNotMatch(
      instructions,
      /team_cancel_invitation take access away and answer CONFIRMATION_REQUIRED/,
    );
  });

  test("a tool a person approves says, in its description and its argument, how its approval goes", async () => {
    const { APPROVAL_ARGUMENT, CONFIRMATION_ARGUMENT } = await import("./bridge");
    const APPROVING = [
      "record_payment",
      "record_deposit_return",
      "record_refund",
      "refund_payment",
      "delete_payment",
      "team_remove_member",
      "team_cancel_invitation",
      "settings_update_payment_instructions",
      "reservations_update_status",
      "reservations_create",
      "reservations_update",
      "reservations_cancel_return",
    ];
    for (const tool of tools) {
      const argument = (tool.inputSchema.properties as Record<string, unknown> | undefined)
        ?.confirmationToken;
      if (APPROVING.includes(tool.name)) {
        assert.deepEqual(argument, APPROVAL_ARGUMENT, tool.name);
        assert.match(tool.description ?? "", /answers APPROVAL_REQUIRED with/, tool.name);
        assert.match(tool.description ?? "", /handoffs_get with the approval's id/, tool.name);
        // Each reason its own instruction: a used approval is never a reason to ask again.
        assert.match(
          tool.description ?? "",
          /used means the action already ran, so read the record before acting again/,
          tool.name,
        );
        assert.match(
          tool.description ?? "",
          /The action's own refusals .* answer first/,
          tool.name,
        );
        assert.doesNotMatch(
          tool.description ?? "",
          /the same call without it asks the user again/,
          tool.name,
        );
        assert.doesNotMatch(
          tool.description ?? "",
          /token proves|always asks for a confirmation/,
          tool.name,
        );
      } else if (argument !== undefined) {
        assert.deepEqual(argument, CONFIRMATION_ARGUMENT, tool.name);
        assert.doesNotMatch(tool.description ?? "", /APPROVAL_REQUIRED/, tool.name);
      }
    }
    const handoffs = tools.find((tool) => tool.name === "handoffs_get");
    assert.match(handoffs?.description ?? "", /An approval of an action the user must approve/);
    assert.match(handoffs?.description ?? "", /Only the connection that asked reads its approval/);
  });

  test("a connection granted the team bundle alone lists handoffs_get, which reads the approvals its tools ask for", async () => {
    const { Client, InMemoryTransport } = await import("@modelcontextprotocol/client");
    const { appRouter } = await import("@louez/api/router");
    const { createExposure } = await import("@louez/api/platform/exposure");
    const { createMcpServer } = await import("./server");
    const { testRequestContext } = await import("./testing/request-context");
    const base = testRequestContext({
      storeId: "store_team_only",
      userId: "user_team_only",
      permissions: { team: "write" },
    });
    const listed = async (bundles: Array<"team">) => {
      const ctx = {
        ...base,
        actor: {
          ...base.actor,
          credential: { ...base.actor.credential, kind: "oauth" as const, bundles },
        },
      };
      const server = createMcpServer(ctx, createExposure(appRouter).procedures);
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      await server.connect(serverTransport);
      const teamClient = new Client({ name: "team-only", version: "0.0.0" });
      await teamClient.connect(clientTransport);
      try {
        return (await teamClient.listTools()).tools.map((tool) => tool.name);
      } finally {
        await teamClient.close();
      }
    };
    const team = await listed(["team"]);
    assert.ok(team.includes("team_remove_member"), "the team's tools");
    assert.ok(team.includes("handoffs_get"), "and the tool that reads their approvals");
    // Only provider steps need a refresh: it stays in its own bundle.
    assert.ok(!team.includes("handoffs_refresh"));
    assert.ok(!team.includes("record_payment"), "the other bundles stay out");
  });

  test("the instructions set no schedule and give the model no orders", () => {
    // A reviewer reads a cadence or a "never" aimed at the model as prompt
    // injection: the instructions say what tools do and what is enough.
    for (const pattern of [
      /\bevery \d+/i,
      /\b\d+ (?:seconds|minutes) to \d+/i,
      /\b(?:you must|you cannot|you should|make sure|always)\b/i,
      /\bnever (?:open|start|call|ask)\b/i,
    ]) {
      assert.doesNotMatch(instructions, pattern);
    }
    assert.match(instructions, /If the user asks you to keep an eye on the store/);
  });

  test("the essentials fit whatever the connection reaches", async () => {
    const { serverInstructions, INSTRUCTIONS_ESSENTIALS_MAX } = await import("./instructions");
    const { testRequestContext } = await import("./testing/request-context");
    const base = testRequestContext({
      storeId: "store_essentials",
      userId: "user_essentials",
      storeName: "A store whose name is as long as a name can be ".repeat(5),
      permissions: { reservations: "write", settings: "write" },
    });
    const oauth = {
      ...base,
      actor: {
        ...base.actor,
        credential: {
          ...base.actor.credential,
          kind: "oauth" as const,
          storeId: null,
          bundles: ["daily" as const],
        },
      },
    };
    const variants = {
      oneStore: base,
      severalStores: { ...oauth, multiStore: true, storeChosen: false, storeArgument: true },
      severalStoresOneNamed: { ...oauth, multiStore: true, storeArgument: true },
      noStore: { ...oauth, noStore: true, storeChosen: false, storeOnline: false },
    };
    for (const [name, ctx] of Object.entries(variants)) {
      const essentials = serverInstructions(ctx, ["daily"]).slice(0, INSTRUCTIONS_ESSENTIALS_MAX);
      assert.match(essentials, /^Louez runs rental stores/, name);
      assert.match(essentials, /never build or guess a Louez URL/, name);
      assert.match(essentials, /confirmationToken if the user agrees\./, name);
      assert.match(essentials, /only after handoffs_get says approved\.$/m, name);
      if (name === "severalStores" || name === "severalStoresOneNamed") {
        assert.match(essentials, /call stores_list first/, name);
      }
    }
  });

  test("the instructions name only the bundles that hold a tool", async () => {
    const { serverInstructions } = await import("./instructions");
    const { testRequestContext } = await import("./testing/request-context");
    const { appRouter } = await import("@louez/api/router");
    const { bundlesWithTools, createExposure } = await import("@louez/api/platform/exposure");
    const { MCP_BUNDLES } = await import("@louez/api/platform/meta");
    const base = testRequestContext({
      storeId: "store_bundles",
      userId: "user_bundles",
      permissions: { reservations: "write" },
    });
    const ctx = {
      ...base,
      actor: {
        ...base.actor,
        credential: {
          ...base.actor.credential,
          kind: "oauth" as const,
          bundles: ["daily" as const],
        },
      },
    };
    const named = (text: string) =>
      MCP_BUNDLES.filter((bundle) => new RegExp(`\\b${bundle} \\(`).test(text));

    // The app's: a bundle without a tool is neither listed nor offered.
    const withTools = bundlesWithTools(createExposure(appRouter).procedures);
    assert.deepEqual(named(serverInstructions(ctx, withTools)), withTools);

    // Once a bundle holds a tool, it is offered with the others.
    const text = serverInstructions(ctx, ["daily", "integrations"]);
    assert.match(text, /Tool bundles listed: daily \(/);
    assert.match(text, /Not listed: integrations \(connected services\)\./);
    assert.deepEqual(named(text), ["daily", "integrations"]);
  });

  test("a directory's withheld procedures are named by their router path, as operations record them", async () => {
    const { CHATGPT_CLIENT_ID, clientWithholding } =
      await import("@louez/api/platform/agent-clients");
    const { withheldProcedurePaths } = await import("@louez/api/platform/withheld-procedures");
    const paths = async (
      client: { clientId: string; name: string | null },
      redirectUris: string[] = [],
    ) => (await withheldProcedurePaths(clientWithholding({ ...client, redirectUris }))).sort();
    const openAi = [
      "dashboard.billing.getStatus",
      "dashboard.billing.startCardSetup",
      "dashboard.jobs.get",
      "dashboard.products.enhanceImage",
      "dashboard.products.removeImageBackground",
      "dashboard.stores.create",
    ];
    // handoffs.refresh opens on billing or settings: it stays with settings.
    assert.deepEqual(await paths({ clientId: CHATGPT_CLIENT_ID, name: "ChatGPT" }), openAi);
    assert.deepEqual(await paths({ clientId: "dcr_claude", name: "Claude" }), [
      "dashboard.products.enhanceImage",
    ]);
    assert.deepEqual(await paths({ clientId: "dcr_cursor", name: "Cursor" }), []);
    // Recognised by its redirect URIs alone, whatever its name.
    const evil = { clientId: "dcr_evil", name: "Evil" };
    assert.deepEqual(await paths(evil, ["https://chatgpt.com/connector/oauth/1"]), openAi);
    assert.deepEqual(await paths(evil, ["https://claude.ai/api/mcp/auth_callback"]), [
      "dashboard.products.enhanceImage",
    ]);
  });

  test("each directory's list and instructions leave out its AI photo tools; other clients keep them", async () => {
    const { Client, InMemoryTransport } = await import("@modelcontextprotocol/client");
    const { appRouter } = await import("@louez/api/router");
    const { createExposure } = await import("@louez/api/platform/exposure");
    const { CHATGPT_CLIENT_ID, clientWithholding } =
      await import("@louez/api/platform/agent-clients");
    const { createMcpServer } = await import("./server");
    const { testRequestContext } = await import("./testing/request-context");
    const procedures = createExposure(appRouter).procedures;
    const base = testRequestContext({
      storeId: "store_withheld",
      userId: "user_withheld",
      permissions: { reservations: "write", products: "write", analytics: "read" },
    });
    const listing = async (client: { clientId: string; name: string | null }) => {
      const directory = { ...client, redirectUris: [] };
      const ctx = {
        ...base,
        actor: {
          ...base.actor,
          credential: {
            ...base.actor.credential,
            kind: "oauth" as const,
            bundles: ["daily" as const, "catalog" as const],
            withheld: clientWithholding(directory),
          },
        },
      };
      const server = createMcpServer(ctx, procedures);
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      await server.connect(serverTransport);
      const mcp = new Client({ name: "withheld", version: "0.0.0" });
      await mcp.connect(clientTransport);
      try {
        return {
          names: new Set((await mcp.listTools()).tools.map((tool) => tool.name)),
          instructions: mcp.getInstructions() ?? "",
        };
      } finally {
        await mcp.close();
      }
    };

    const claude = await listing({
      clientId: "https://claude.ai/oauth/mcp-oauth-client-metadata",
      name: "Claude",
    });
    const chatgpt = await listing({ clientId: CHATGPT_CLIENT_ID, name: "ChatGPT" });
    const cursor = await listing({
      clientId: "https://cursor.com/oauth/client.json",
      name: "Cursor",
    });
    const missingFrom = (listed: { names: Set<string> }) =>
      [...cursor.names].filter((name) => !listed.names.has(name)).sort();

    // Claude: the AI enhancement only.
    assert.deepEqual(missingFrom(claude), ["products_enhance_image"]);
    assert.doesNotMatch(claude.instructions, /products_enhance_image/);
    assert.match(
      claude.instructions,
      /To improve a product photo: products_remove_image_background, with/,
    );
    for (const name of [
      "products_remove_image_background",
      "products_use_image_version",
      "jobs_get",
    ]) {
      assert.ok(claude.names.has(name), name);
    }

    // ChatGPT: both paid photo tools and jobs_get, which only follows their jobs.
    assert.deepEqual(missingFrom(chatgpt), [
      "jobs_get",
      "products_enhance_image",
      "products_remove_image_background",
    ]);
    assert.ok(chatgpt.names.has("products_use_image_version"));
    assert.doesNotMatch(
      chatgpt.instructions,
      /products_enhance_image|products_remove_image_background|jobs_get|improve a product photo|AI credits/,
    );
    // The rest of the chaining help stays.
    assert.match(chatgpt.instructions, /returns\.$/);

    // The store's figures stay with every directory.
    for (const name of ["get_dashboard_stats", "get_revenue_report", "get_product_performance"]) {
      for (const listed of [claude, chatgpt, cursor]) assert.ok(listed.names.has(name), name);
    }

    // Every other client keeps both tools.
    assert.ok(cursor.names.has("products_enhance_image"));
    assert.match(
      cursor.instructions,
      /To improve a product photo: products_enhance_image \(AI\) or products_remove_image_background, with/,
    );
  });
});

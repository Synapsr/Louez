import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";
import { sha256, stableStringify } from "../../platform/hash";
import { createMemoryStorage } from "../../platform/memory-storage";
import type { SignedDocumentsPort } from "../../platform/ports/signed-documents";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls, TEST_APP_URL } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "reservation-signing-test-secret";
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
          return id ? { user: { id, email: `${id}@sg.test` } } : null;
        },
      },
    },
  },
});

// Signing links, on the database: the store creates one for a document, the
// customer opens it and signs on its page (services/signing-links.ts, which
// the page calls with the PDF it rendered). A link holds the fingerprint of
// the document it was made for, and signs only that. Each signature keeps its
// PDF as a version that nothing rewrites; terms changed afterwards ask for a
// new one.

const OWNER = "sg_owner_user_0000001";
const MEMBER = "sg_member_user_000001";
const STORE = "sg_store_a_0000000001";
const OTHER_STORE = "sg_store_b_0000000001";
const CUSTOMER = "sg_customer_000000001";
const PRODUCT = "sg_product_0000000001";

const pdf = (text: string) => `data:application/pdf;base64,${Buffer.from(text).toString("base64")}`;
const PNG = "data:image/png;base64,iVBORw0KGgo=";

describe("signing links (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let orm: typeof import("drizzle-orm");
  let links: typeof import("../../services/signing-links");
  let numbers: typeof import("../../services/document-numbers");
  let terms: typeof import("../../services/contract-terms");
  let sign: typeof import("../../services/reservation-sign");
  let apiKeys: typeof import("../../services/api-keys");
  let router: typeof import("./reservations").dashboardReservationsRouter;
  let inspectionsRouter: typeof import("./inspections").dashboardInspectionsRouter;

  /**
   * The app's documents (apps/web lib/signing), reduced to what the PDF
   * depends on here: the number and the terms of a contract, the number and
   * the findings of a report.
   */
  const documents: SignedDocumentsPort = {
    async fingerprint(tx, target) {
      if (target.type === "contract") {
        const [row] = await tx
          .select({ number: louezDb.reservations.contractNumber })
          .from(louezDb.reservations)
          .where(orm.eq(louezDb.reservations.id, target.reservationId));
        const termsHash = await terms.readContractTermsHash(target.reservationId, tx);
        return row && termsHash ? sha256(stableStringify({ number: row.number, termsHash })) : null;
      }
      const [report] = await tx
        .select({
          number: louezDb.inspections.reportNumber,
          notes: louezDb.inspections.notes,
          hasDamage: louezDb.inspections.hasDamage,
        })
        .from(louezDb.inspections)
        .where(orm.eq(louezDb.inspections.id, target.inspectionId));
      if (!report) return null;
      const findings = await tx
        .select({
          condition: louezDb.inspectionItems.overallCondition,
          notes: louezDb.inspectionItems.notes,
        })
        .from(louezDb.inspectionItems)
        .where(orm.eq(louezDb.inspectionItems.inspectionId, target.inspectionId))
        .orderBy(louezDb.inspectionItems.id);
      return sha256(stableStringify({ report, findings }));
    },
    async render(target, { locale, signature }) {
      const number = await numbers.ensureDocumentNumber(target);
      const contentHash = await louezDb.db.transaction((tx) => documents.fingerprint(tx, target));
      if (!number || !contentHash) return null;
      return {
        contentHash,
        number,
        fileName: `${number}.pdf`,
        fileUrl: pdf(`${number} ${signature.method}`),
        locale,
      };
    },
  };

  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    storage: createMemoryStorage(),
    urls: createTestUrls(),
    afterCommit: () => {},
    runReservationEffects: async () => {},
    insurance: { createContract: async () => null, cancelContract: async () => {} },
    newStores: createTestNewStores(),
    dispatchEffects: () => {},
    signedDocuments: documents,
  };

  before(async () => {
    database = await createTestDatabase("api_reservation_signing");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    orm = await import("drizzle-orm");
    links = await import("../../services/signing-links");
    numbers = await import("../../services/document-numbers");
    terms = await import("../../services/contract-terms");
    sign = await import("../../services/reservation-sign");
    apiKeys = await import("../../services/api-keys");
    ({ dashboardReservationsRouter: router } = await import("./reservations"));
    ({ dashboardInspectionsRouter: inspectionsRouter } = await import("./inspections"));
    const { db } = louezDb;

    await db.insert(louezDb.users).values([
      { id: OWNER, email: "owner@sg.test", name: "Olga Owner" },
      { id: MEMBER, email: "member@sg.test", name: "Mia Member" },
    ]);
    await db.insert(louezDb.stores).values([
      {
        id: STORE,
        userId: OWNER,
        name: "Signing",
        slug: "sg-store",
        settings: { reservationMode: "payment", advanceNoticeMinutes: 0, locale: "de" },
      },
      { id: OTHER_STORE, userId: OWNER, name: "Other", slug: "sg-other" },
    ]);
    await db.insert(louezDb.storeMembers).values([
      { storeId: STORE, userId: OWNER, role: "owner" },
      { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
      { storeId: STORE, userId: MEMBER, role: "member" },
    ]);
    await db.insert(louezDb.products).values({
      id: PRODUCT,
      storeId: STORE,
      name: "Kayak",
      price: "20.00",
      pricingMode: "day",
    });
    await db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "ada@sg.test",
      firstName: "Ada",
      lastName: "Lovelace",
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  beforeEach(async () => {
    const { db } = louezDb;
    await db.delete(louezDb.signingLinks);
    await db.delete(louezDb.documents);
    await db.delete(louezDb.reservationContractSignatures);
    await db.delete(louezDb.reservationActivity);
    await db.delete(louezDb.inspectionItems);
    await db.delete(louezDb.inspections);
    await db.delete(louezDb.reservationItems);
    await db.delete(louezDb.reservations);
    await db.delete(louezDb.documentSequences);
  });

  // --- Fixtures -----------------------------------------------------------------

  let counter = 0;
  /** A confirmed reservation with one line, in French. */
  async function reservation(values: { status?: "confirmed" | "completed" } = {}) {
    const suffix = String(++counter).padStart(6, "0");
    const id = `sg_reservation_${suffix}`;
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId: CUSTOMER,
      number: `SG-${suffix}`,
      status: values.status ?? "confirmed",
      locale: "fr",
      startDate: new Date("2031-05-10T09:00:00.000Z"),
      endDate: new Date("2031-05-12T09:00:00.000Z"),
      subtotalAmount: "40.00",
      depositAmount: "100.00",
      totalAmount: "40.00",
    });
    await louezDb.db.insert(louezDb.reservationItems).values({
      id: `sg_line_00000_${suffix}`,
      reservationId: id,
      productId: PRODUCT,
      quantity: 1,
      unitPrice: "20.00",
      depositPerUnit: "100.00",
      totalPrice: "40.00",
      productSnapshot: { name: "Kayak", description: null, images: [] },
    });
    return id;
  }

  /** A departure inspection the team completed (or left a draft). */
  async function inspection(reservationId: string, status: "draft" | "completed" = "completed") {
    const id = `sg_inspection_${String(++counter).padStart(6, "0")}`;
    await louezDb.db.insert(louezDb.inspections).values({
      id,
      storeId: STORE,
      reservationId,
      type: "departure",
      status,
    });
    await louezDb.db.insert(louezDb.inspectionItems).values({
      inspectionId: id,
      reservationItemId: `sg_line_00000_${reservationId.slice(-6)}`,
      productSnapshot: { name: "Kayak" },
      overallCondition: "good",
    });
    return id;
  }

  // --- Callers ------------------------------------------------------------------

  const session = (userId = OWNER, storeId = STORE): BaseContext => ({
    headers: new Headers({
      [SESSION_HEADER]: userId,
      cookie: `louez_active_store=${storeId}`,
    }),
    transport: "rpc",
    ports,
    receipt: {},
  });

  type Client = RouterClient<typeof router>;
  const client = (userId = OWNER, storeId = STORE): Client =>
    orpc.createRouterClient(router, {
      path: ["dashboard", "reservations"],
      context: session(userId, storeId),
    }) as Client;

  const inspectionsClient = (context: BaseContext = session()) =>
    orpc.createRouterClient(inspectionsRouter, {
      path: ["dashboard", "inspections"],
      context,
    }) as RouterClient<typeof inspectionsRouter>;

  type Permissions = Parameters<typeof apiKeys.createApiKey>[0]["permissions"];
  /** A call with an API key of the store, with the permissions given. */
  async function apiKeyContext(permissions: Permissions): Promise<BaseContext> {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Signing agent",
      permissions,
    });
    return {
      headers: new Headers({ authorization: `Bearer ${created.key}` }),
      transport: "openapi",
      ports,
      receipt: {},
    };
  }
  const apiKeyClient = async (permissions: Permissions): Promise<Client> =>
    orpc.createRouterClient(router, {
      path: ["dashboard", "reservations"],
      context: await apiKeyContext(permissions),
    }) as Client;

  const codeOf = (call: Promise<unknown>) =>
    call.then(
      () => "done",
      (error: { code?: string; data?: { code?: string } }) =>
        error.data?.code ?? error.code ?? String(error),
    );

  const tokenOf = (url: string) => {
    assert.ok(url.startsWith(`${TEST_APP_URL}/sign/`), url);
    return url.slice(`${TEST_APP_URL}/sign/`.length);
  };

  /**
   * The customer's page (apps/web lib/signing/sign-with-link.ts): the PDF
   * rendered with their signature as the document stands, then signed.
   */
  async function signOnPage(
    token: string,
    text = "signed",
    checked: Pick<SignedDocumentsPort, "fingerprint"> = documents,
  ) {
    const opened = await links.openSigningLink(token);
    assert.ok(opened);
    const target = links.signingTarget(opened);
    assert.ok(target);
    const signature = {
      signerName: "Ada Lovelace",
      image: PNG,
      ip: "203.0.113.7",
      signedAt: new Date(Math.floor(Date.now() / 1000) * 1000),
    };
    const rendered = await documents.render(target, {
      locale: "fr",
      signature: {
        signedAt: signature.signedAt,
        method: "signing_link",
        ip: signature.ip,
        drawn: { signerName: signature.signerName, image: signature.image },
      },
    });
    assert.ok(rendered);
    return links.signWithLink(token, signature, { ...rendered, fileUrl: pdf(text) }, checked);
  }

  const reservationRow = async (id: string) =>
    (
      await louezDb.db
        .select()
        .from(louezDb.reservations)
        .where(orm.eq(louezDb.reservations.id, id))
    )[0];

  const inspectionRow = async (id: string) =>
    (
      await louezDb.db.select().from(louezDb.inspections).where(orm.eq(louezDb.inspections.id, id))
    )[0];

  const linkRow = async (id: string) =>
    (
      await louezDb.db
        .select()
        .from(louezDb.signingLinks)
        .where(orm.eq(louezDb.signingLinks.id, id))
    )[0];

  const signedRows = (reservationId: string) =>
    louezDb.db
      .select()
      .from(louezDb.documents)
      .where(
        orm.and(
          orm.eq(louezDb.documents.reservationId, reservationId),
          orm.isNotNull(louezDb.documents.version),
        ),
      )
      .orderBy(louezDb.documents.version);

  /**
   * A signature recorded before Louez kept signed versions, as an instance
   * upgraded to them holds it: the terms it stood on read by migration 0142
   * (its own statement, run here), and its PDF as version 1 when it was
   * stored after it.
   */
  async function legacySignature(id: string, { pdfKept }: { pdfKept: boolean }) {
    const signedAt = new Date("2031-04-01T10:00:00.000Z");
    await louezDb.db
      .update(louezDb.reservations)
      .set({ signedAt, signatureMethod: "checkout", signatureIp: "192.0.2.9" })
      .where(orm.eq(louezDb.reservations.id, id));
    const migration = await readFile(
      new URL(
        "migrations/0142_signed_documents_and_signing_links.sql",
        new URL(".", `file://${require.resolve("@louez/db")}`),
      ),
      "utf8",
    );
    const capture = migration
      .split("--> statement-breakpoint")
      .find((statement) => statement.includes("SET r.`legacy_signed_terms`"));
    assert.ok(capture);
    await louezDb.db.execute(orm.sql.raw(capture));
    if (pdfKept) {
      await louezDb.db.insert(louezDb.documents).values({
        reservationId: id,
        type: "contract",
        number: "2031-0042",
        fileUrl: pdf("legacy"),
        fileName: "contrat.pdf",
        version: 1,
        signedAt,
        signatureMethod: "checkout",
      });
    }
  }

  /** A transaction that holds the customer's row with a change not committed yet, as a customer write does. */
  function holdCustomer(change: Partial<typeof louezDb.customers.$inferInsert>) {
    let release = () => {};
    let taken = () => {};
    const lockTaken = new Promise<void>((resolve) => {
      taken = resolve;
    });
    const held = louezDb.db.transaction(async (tx) => {
      await louezDb.lockCustomerRow(tx, CUSTOMER);
      await tx.update(louezDb.customers).set(change).where(orm.eq(louezDb.customers.id, CUSTOMER));
      taken();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    return {
      taken: lockTaken,
      commit: async () => {
        release();
        await held;
      },
    };
  }

  const restoreCustomer = () =>
    louezDb.db
      .update(louezDb.customers)
      .set({ firstName: "Ada", lastName: "Lovelace" })
      .where(orm.eq(louezDb.customers.id, CUSTOMER));

  /** Long enough for a statement sent to reach the lock it waits for. */
  const settleLocks = () => new Promise((resolve) => setTimeout(resolve, 400));

  // --- Links --------------------------------------------------------------------

  test("a link opens for 15 minutes, in the reservation's language, its secret never stored", async () => {
    const id = await reservation();
    const before = Date.now();
    const link = await client(MEMBER).createSigningLink({ id, documentType: "contract" });

    assert.equal(link.status, "active");
    assert.equal(link.documentVersion, 1);
    assert.equal(link.locale, "fr", "the reservation's language before the store's");
    assert.deepEqual(link.createdBy, { id: MEMBER, name: "Mia Member" });
    const lifetime = link.expiresAt.getTime() - link.createdAt.getTime();
    assert.equal(lifetime, 15 * 60_000);
    assert.ok(link.createdAt.getTime() >= before - 1000);

    const token = tokenOf(link.url);
    const row = await linkRow(link.id);
    assert.ok(row);
    assert.ok(!token.endsWith(row.secretHash) && row.secretHash.length === 64);
    assert.equal(JSON.stringify(row).includes(token.slice(21)), false, "the secret is not kept");

    const opened = await links.openSigningLink(token);
    assert.equal(opened?.reservationId, id);
    assert.equal(opened?.status, "active");
    // A forged secret, or a malformed token, opens nothing.
    assert.equal(await links.openSigningLink(`${link.id}${"A".repeat(43)}`), null);
    assert.equal(await links.openSigningLink("not-a-token"), null);

    const chosen = await client().createSigningLink({ id, documentType: "contract", locale: "ja" });
    assert.equal(chosen.locale, "ja");
  });

  test("a new link closes the document's earlier one; revoking is one call, and idempotent", async () => {
    const id = await reservation();
    const first = await client().createSigningLink({ id, documentType: "contract" });
    const second = await client().createSigningLink({ id, documentType: "contract" });
    assert.equal((await client().getSigningLink({ id, linkId: first.id })).status, "revoked");
    assert.equal((await client().getSigningLink({ id, linkId: second.id })).status, "active");

    const revoked = await client().revokeSigningLink({ id, linkId: second.id });
    assert.equal(revoked.status, "revoked");
    assert.ok(revoked.revokedAt);
    const again = await client().revokeSigningLink({ id, linkId: second.id });
    assert.equal(again.revokedAt?.getTime(), revoked.revokedAt.getTime());

    assert.equal(await codeOf(signOnPage(tokenOf(second.url))), "SIGNING_LINK_CLOSED");
    assert.equal((await signedRows(id)).length, 0);
  });

  test("an expired link signs nothing", async () => {
    const id = await reservation();
    const link = await client().createSigningLink({ id, documentType: "contract" });
    await louezDb.db
      .update(louezDb.signingLinks)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(orm.eq(louezDb.signingLinks.id, link.id));

    assert.equal((await client().getSigningLink({ id, linkId: link.id })).status, "expired");
    assert.equal(await codeOf(signOnPage(tokenOf(link.url))), "SIGNING_LINK_CLOSED");
    assert.equal((await reservationRow(id))?.signedAt, null);
  });

  test("a link that expires while its signature awaits the locks signs nothing", async () => {
    const id = await reservation();
    const link = await client().createSigningLink({ id, documentType: "contract" });
    // A whole second: the column keeps no fraction.
    const expiresAt = new Date(Math.ceil((Date.now() + 2000) / 1000) * 1000);
    await louezDb.db
      .update(louezDb.signingLinks)
      .set({ expiresAt })
      .where(orm.eq(louezDb.signingLinks.id, link.id));
    // Another write holds the link's row past its expiry: the signature, sent
    // while the link was open, waits for it.
    let taken = () => {};
    let release = () => {};
    const lockTaken = new Promise<void>((resolve) => {
      taken = resolve;
    });
    const held = louezDb.db.transaction(async (tx) => {
      await tx
        .select({ id: louezDb.signingLinks.id })
        .from(louezDb.signingLinks)
        .where(orm.eq(louezDb.signingLinks.id, link.id))
        .for("update");
      taken();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    await lockTaken;
    const signing = codeOf(signOnPage(tokenOf(link.url)));
    await new Promise((resolve) => setTimeout(resolve, expiresAt.getTime() - Date.now() + 300));
    release();
    await held;

    assert.equal(await signing, "SIGNING_LINK_CLOSED");
    assert.equal((await signedRows(id)).length, 0);
    assert.equal((await reservationRow(id))?.signedAt, null);
  });

  test("another store's reservation and links are not found", async () => {
    const id = await reservation();
    const link = await client().createSigningLink({ id, documentType: "contract" });
    const other = client(OWNER, OTHER_STORE);
    assert.equal(
      await codeOf(other.createSigningLink({ id, documentType: "contract" })),
      "RESERVATION_NOT_FOUND",
    );
    assert.equal(
      await codeOf(other.getSigningLink({ id, linkId: link.id })),
      "SIGNING_LINK_NOT_FOUND",
    );
    assert.equal(
      await codeOf(other.revokeSigningLink({ id, linkId: link.id })),
      "SIGNING_LINK_NOT_FOUND",
    );
    assert.equal((await client().getSigningLink({ id, linkId: link.id })).status, "active");
  });

  test("a closed reservation has no contract to sign", async () => {
    const id = await reservation({ status: "completed" });
    assert.equal(
      await codeOf(client().createSigningLink({ id, documentType: "contract" })),
      "CONTRACT_NOT_SIGNABLE",
    );
  });

  // --- Signing the contract -----------------------------------------------------

  test("the customer signs once: the PDF is kept as version 1, with who made the link", async () => {
    const id = await reservation();
    const link = await client(MEMBER).createSigningLink({ id, documentType: "contract" });
    const token = tokenOf(link.url);
    const signed = await signOnPage(token, "contract v1");
    assert.equal(signed.version, 1);

    const [document] = await signedRows(id);
    assert.ok(document);
    assert.equal(document.version, 1);
    assert.equal(document.type, "contract");
    assert.equal(document.fileUrl, pdf("contract v1"));
    assert.equal(document.signatureMethod, "signing_link");
    assert.equal(document.signerName, "Ada Lovelace");
    assert.equal(document.signatureIp, "203.0.113.7");
    assert.equal(document.signingLinkId, link.id);
    assert.equal(document.initiatedByUserId, MEMBER, "the member who made the link");
    assert.equal(document.contentHash, (await linkRow(link.id))?.contentHash);

    const used = await client().getSigningLink({ id, linkId: link.id });
    assert.equal(used.status, "used");
    assert.equal(used.signedDocumentId, document.id);
    // Single use: the same link, or a new one, signs nothing more.
    assert.equal(await codeOf(signOnPage(token)), "SIGNING_LINK_CLOSED");
    assert.equal(
      await codeOf(client().createSigningLink({ id, documentType: "contract" })),
      "CONTRACT_ALREADY_SIGNED",
    );

    const view = await client().get({ id });
    assert.equal(view.signatureMethod, "signing_link");
    assert.deepEqual(view.contract, {
      status: "signed",
      version: 1,
      signedDocumentVersion: 1,
      signedVersionMissing: false,
      signerName: "Ada Lovelace",
      initiatedBy: { id: MEMBER, name: "Mia Member" },
    });
    assert.equal(view.signedDocuments.length, 1);
    assert.equal(view.signedDocuments[0]?.signingLinkId, link.id);

    const [activity] = await louezDb.db
      .select()
      .from(louezDb.reservationActivity)
      .where(
        orm.and(
          orm.eq(louezDb.reservationActivity.reservationId, id),
          orm.eq(louezDb.reservationActivity.activityType, "contract_signed"),
        ),
      );
    assert.equal(activity?.userId, MEMBER);
    assert.deepEqual(activity?.metadata, {
      method: "signing_link",
      signerName: "Ada Lovelace",
      version: 1,
      signingLinkId: link.id,
    });
  });

  test("a link signs only the document it was made for: changed since, DOCUMENT_STALE", async () => {
    const id = await reservation();
    const link = await client().createSigningLink({ id, documentType: "contract" });
    const token = tokenOf(link.url);

    await louezDb.db
      .update(louezDb.reservations)
      .set({ endDate: new Date("2031-05-13T09:00:00.000Z") })
      .where(orm.eq(louezDb.reservations.id, id));

    assert.equal(await codeOf(signOnPage(token, "stale")), "DOCUMENT_STALE");
    // Opened again, the page renders the new terms: the link still refuses them.
    assert.equal(await codeOf(signOnPage(token, "stale again")), "DOCUMENT_STALE");
    assert.equal((await signedRows(id)).length, 0, "nothing is written");
    assert.equal((await reservationRow(id))?.signedAt, null);
    assert.equal((await client().getSigningLink({ id, linkId: link.id })).status, "active");

    // A PDF that does not show the link's document is refused as well.
    const opened = await links.openSigningLink(token);
    assert.ok(opened);
    assert.equal(
      await codeOf(
        links.signWithLink(
          token,
          { signerName: "Ada Lovelace", image: PNG, ip: null, signedAt: new Date() },
          {
            contentHash: "0".repeat(64),
            number: "forged",
            fileName: "forged.pdf",
            fileUrl: pdf("forged"),
            locale: "fr",
          },
          documents,
        ),
      ),
      "DOCUMENT_STALE",
    );

    // A new link holds the terms as they stand, and signs them.
    const renewed = await client().createSigningLink({ id, documentType: "contract" });
    assert.notEqual((await linkRow(renewed.id))?.contentHash, opened.contentHash);
    assert.equal((await signOnPage(tokenOf(renewed.url), "contract v1")).version, 1);
    assert.equal((await client().getSigningLink({ id, linkId: link.id })).status, "revoked");
  });

  test("the customer's name and address are terms: changed, the signed contract is outdated", async () => {
    const id = await reservation();
    await signOnPage(
      tokenOf((await client().createSigningLink({ id, documentType: "contract" })).url),
    );
    assert.equal((await client().get({ id })).contract.status, "signed");

    await louezDb.db
      .update(louezDb.customers)
      .set({ address: "12 rue des Lilas" })
      .where(orm.eq(louezDb.customers.id, CUSTOMER));
    try {
      assert.equal((await client().get({ id })).contract.status, "outdated");
    } finally {
      await louezDb.db
        .update(louezDb.customers)
        .set({ address: null })
        .where(orm.eq(louezDb.customers.id, CUSTOMER));
    }
  });

  test("a signed version is never rewritten: changed terms ask for version 2, beside it", async () => {
    const id = await reservation();
    const first = await client().createSigningLink({ id, documentType: "contract" });
    await signOnPage(tokenOf(first.url), "contract v1");
    const [v1] = await signedRows(id);
    assert.ok(v1);

    // Downloaded again: the same bytes.
    const read = await client().getSignedDocument({ id, documentId: v1.id });
    assert.equal(read.contentBase64, Buffer.from("contract v1").toString("base64"));
    assert.equal(read.version, 1);
    // The dashboard's download, for the store the link names.
    assert.equal(
      read.downloadUrl,
      `${TEST_APP_URL}/api/reservations/${id}/signed-documents/${v1.id}?store=${STORE}`,
    );

    // An extension: the terms the customer signed are no longer the reservation's.
    await louezDb.db
      .update(louezDb.reservations)
      .set({ endDate: new Date("2031-05-14T09:00:00.000Z"), totalAmount: "80.00" })
      .where(orm.eq(louezDb.reservations.id, id));
    const outdated = await client().get({ id });
    assert.equal(outdated.contract.status, "outdated");
    assert.equal(outdated.contract.version, 2);
    assert.equal(outdated.contract.signedDocumentVersion, 1, "the newest version signed");

    const second = await client().createSigningLink({ id, documentType: "contract" });
    assert.equal(second.documentVersion, 2);
    await signOnPage(tokenOf(second.url), "contract v2");

    const versions = await signedRows(id);
    assert.deepEqual(
      versions.map((row) => [row.version, row.fileUrl]),
      [
        [1, pdf("contract v1")],
        [2, pdf("contract v2")],
      ],
    );
    assert.equal(versions[0]?.contentHash, v1.contentHash, "version 1 as it was signed");
    assert.notEqual(versions[1]?.contentHash, v1.contentHash);
    assert.equal((await client().get({ id })).contract.status, "signed");
    assert.equal(
      (await client().getSignedDocument({ id, documentId: v1.id })).contentBase64,
      Buffer.from("contract v1").toString("base64"),
    );
  });

  test("a contract is numbered once, from the store's sequence: every version prints it", async () => {
    const year = new Date().getFullYear();
    const id = await reservation();
    assert.equal((await reservationRow(id))?.contractNumber, null);
    await client().createSigningLink({ id, documentType: "contract" });
    assert.equal((await reservationRow(id))?.contractNumber, `${year}-0001`);
    // A new link, or another reservation, takes no number of this one.
    const link = await client().createSigningLink({ id, documentType: "contract" });
    const next = await reservation();
    await client().createSigningLink({ id: next, documentType: "contract" });
    assert.equal((await reservationRow(next))?.contractNumber, `${year}-0002`);

    await signOnPage(tokenOf(link.url));
    await louezDb.db
      .update(louezDb.reservations)
      .set({ totalAmount: "60.00" })
      .where(orm.eq(louezDb.reservations.id, id));
    await signOnPage(
      tokenOf((await client().createSigningLink({ id, documentType: "contract" })).url),
    );
    assert.deepEqual(
      (await signedRows(id)).map((row) => [row.version, row.number]),
      [
        [1, `${year}-0001`],
        [2, `${year}-0001`],
      ],
    );
  });

  test("a signed document of another store is not found", async () => {
    const id = await reservation();
    const link = await client().createSigningLink({ id, documentType: "contract" });
    await signOnPage(tokenOf(link.url));
    const [document] = await signedRows(id);
    assert.ok(document);
    assert.equal(
      await codeOf(client(OWNER, OTHER_STORE).getSignedDocument({ id, documentId: document.id })),
      "SIGNED_DOCUMENT_NOT_FOUND",
    );
  });

  test("a contract prints its payments: its link and signed versions need payments read", async () => {
    const id = await reservation();
    const inspectionId = await inspection(id);
    await signOnPage(
      tokenOf((await client().createSigningLink({ id, documentType: "contract" })).url),
    );
    await signOnPage(
      tokenOf((await client().createSigningLink({ id, documentType: "departure_inspection" })).url),
    );
    const [contract, report] = await signedRows(id).then((rows) =>
      ["contract", "departure_inspection"].map((type) => rows.find((row) => row.type === type)),
    );
    assert.ok(contract && report);
    assert.equal(report.inspectionId, inspectionId);

    const permissions: Permissions = {
      reservations: "write",
      products: "none",
      customers: "read",
      categories: "none",
      payments: "none",
      analytics: "none",
      settings: "none",
    };
    const withoutPayments = await apiKeyClient(permissions);
    assert.equal(
      await codeOf(withoutPayments.createSigningLink({ id, documentType: "contract" })),
      "PERMISSION_DENIED",
    );
    assert.equal(
      await codeOf(withoutPayments.getSignedDocument({ id, documentId: contract.id })),
      "PERMISSION_DENIED",
    );
    // The report prints no payment.
    const read = await withoutPayments.getSignedDocument({ id, documentId: report.id });
    assert.equal(read.documentType, "departure_inspection");

    const withPayments = await apiKeyClient({ ...permissions, payments: "read" });
    assert.equal(
      (await withPayments.getSignedDocument({ id, documentId: contract.id })).version,
      1,
    );
  });

  // --- Signed elsewhere than on a link ------------------------------------------

  test("terms accepted online are kept with their PDF, in the same transaction", async () => {
    const id = await reservation();
    const accepted = await sign.acceptReservationContract({
      reservationId: id,
      storeId: STORE,
      ip: "198.51.100.4",
      method: "account",
      documents,
    });
    assert.ok(accepted.ok);

    const [document] = await signedRows(id);
    assert.ok(document);
    const signed = await reservationRow(id);
    assert.equal(document.version, 1);
    assert.equal(document.signatureMethod, "account");
    assert.equal(document.signerName, null);
    assert.equal(document.number, signed?.contractNumber);
    assert.equal(document.signedAt?.getTime(), signed?.signedAt?.getTime());
    assert.equal(document.fileUrl, pdf(`${signed?.contractNumber} account`));
    assert.deepEqual(
      await sign.acceptReservationContract({
        reservationId: id,
        storeId: STORE,
        ip: null,
        method: "account",
        documents,
      }),
      { ok: false, reason: "already_signed" },
    );
  });

  test("terms changed while their PDF renders are not accepted: nothing is written", async () => {
    const id = await reservation();
    const accepted = await sign.acceptReservationContract({
      reservationId: id,
      storeId: STORE,
      ip: null,
      method: "payment_page",
      documents: {
        ...documents,
        async render(target, options) {
          const rendered = await documents.render(target, options);
          await louezDb.db
            .update(louezDb.reservations)
            .set({ totalAmount: "45.00" })
            .where(orm.eq(louezDb.reservations.id, id));
          return rendered;
        },
      },
    });
    assert.deepEqual(accepted, { ok: false, reason: "stale" });
    assert.equal((await signedRows(id)).length, 0);
    const row = await reservationRow(id);
    assert.equal(row?.signedAt, null);
    assert.equal(row?.signedTermsHash, null);
  });

  test("a signature recorded before signed copies were kept says so, and forges none", async () => {
    const id = await reservation();
    await legacySignature(id, { pdfKept: false });

    const view = await client().get({ id });
    assert.equal(view.contract.status, "signed");
    assert.equal(view.contract.signedVersionMissing, true);
    assert.equal(view.contract.signedDocumentVersion, null);
    assert.equal(view.signedDocuments.length, 0);
    assert.equal(
      await codeOf(client().createSigningLink({ id, documentType: "contract" })),
      "CONTRACT_ALREADY_SIGNED",
    );
  });

  test("a signature from before fingerprints is outdated once extended: pickup waits for version 2", async () => {
    const [store] = await louezDb.db
      .select({ settings: louezDb.stores.settings })
      .from(louezDb.stores)
      .where(orm.eq(louezDb.stores.id, STORE));
    assert.ok(store?.settings);
    await louezDb.db
      .update(louezDb.stores)
      .set({ settings: { ...store.settings, contractSignatureMode: "required" } })
      .where(orm.eq(louezDb.stores.id, STORE));
    try {
      for (const pdfKept of [true, false]) {
        const id = await reservation();
        await legacySignature(id, { pdfKept });
        assert.equal((await client().get({ id })).contract.status, "signed");

        // Extended by a day after the upgrade: not the terms it stood on.
        await louezDb.db
          .update(louezDb.reservations)
          .set({ endDate: new Date("2031-05-13T09:00:00.000Z"), totalAmount: "60.00" })
          .where(orm.eq(louezDb.reservations.id, id));
        const view = await client().get({ id });
        assert.equal(view.contract.status, "outdated", `pdf kept: ${pdfKept}`);
        assert.equal(
          await codeOf(client().updateStatus({ id, status: "ongoing" })),
          "CONTRACT_UNSIGNED",
          "no pickup on terms the customer did not sign",
        );

        // The signature before keeps version 1, its PDF kept or not: the new one is 2.
        const link = await client().createSigningLink({ id, documentType: "contract" });
        assert.equal(link.documentVersion, 2);
        await signOnPage(tokenOf(link.url), "contract v2");
        assert.equal(
          (await signedRows(id)).at(-1)?.version,
          2,
          "the extension signed as version 2",
        );
        const signed = await reservationRow(id);
        assert.equal(signed?.legacySignedTerms, null, "the new signature has its fingerprint");
        assert.ok(signed?.signedTermsHash);
        assert.equal((await client().get({ id })).contract.status, "signed");
        const [activity] = await louezDb.db
          .select({ metadata: louezDb.reservationActivity.metadata })
          .from(louezDb.reservationActivity)
          .where(
            orm.and(
              orm.eq(louezDb.reservationActivity.reservationId, id),
              orm.eq(louezDb.reservationActivity.activityType, "contract_signed"),
            ),
          );
        // Without its PDF, the signature replaced stays in the history.
        assert.deepEqual(
          pdfKept
            ? null
            : {
                version: activity?.metadata?.unkeptVersion,
                signedAt: activity?.metadata?.unkeptSignedAt,
                ip: activity?.metadata?.unkeptIp,
              },
          pdfKept ? null : { version: 1, signedAt: "2031-04-01T10:00:00.000Z", ip: "192.0.2.9" },
        );
        assert.equal(activity?.metadata?.version, 2);
        assert.equal((await client().updateStatus({ id, status: "ongoing" })).to, "ongoing");
      }
    } finally {
      await louezDb.db
        .update(louezDb.stores)
        .set({ settings: store.settings })
        .where(orm.eq(louezDb.stores.id, STORE));
    }
  });

  test("a customer changed while the signature waits for the customer's lock: DOCUMENT_STALE", async () => {
    const id = await reservation();
    const link = await client().createSigningLink({ id, documentType: "contract" });
    const write = holdCustomer({ lastName: "King" });
    try {
      await write.taken;
      // The page rendered the contract as committed; the signature waits for the customer.
      const signing = codeOf(signOnPage(tokenOf(link.url)));
      await settleLocks();
      await write.commit();
      assert.equal(await signing, "DOCUMENT_STALE", "never signed on a name it did not show");
      assert.equal((await signedRows(id)).length, 0);
      assert.equal((await reservationRow(id))?.signedAt, null);
    } finally {
      await write.commit();
      await restoreCustomer();
    }
  });

  test("a customer changed while an online acceptance waits for the customer's lock: stale", async () => {
    const id = await reservation();
    const write = holdCustomer({ firstName: "Augusta" });
    try {
      await write.taken;
      const accepting = sign.acceptReservationContract({
        reservationId: id,
        storeId: STORE,
        ip: null,
        method: "account",
        documents,
      });
      await settleLocks();
      await write.commit();
      assert.deepEqual(await accepting, { ok: false, reason: "stale" });
      assert.equal((await signedRows(id)).length, 0);
    } finally {
      await write.commit();
      await restoreCustomer();
    }
  });

  test("a customer change sent while a signature commits waits for it, then outdates it", async () => {
    const id = await reservation();
    const link = await client().createSigningLink({ id, documentType: "contract" });
    // The signature holds its locks while it checks the document.
    let reached = () => {};
    let proceed = () => {};
    const checking = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      proceed = resolve;
    });
    const signing = signOnPage(tokenOf(link.url), "signed", {
      async fingerprint(tx, target) {
        reached();
        await gate;
        return documents.fingerprint(tx, target);
      },
    });
    await checking;
    let changed = false;
    const change = louezDb.db
      .transaction(async (tx) => {
        await louezDb.lockCustomerRow(tx, CUSTOMER);
        await tx
          .update(louezDb.customers)
          .set({ lastName: "King" })
          .where(orm.eq(louezDb.customers.id, CUSTOMER));
      })
      .then(() => {
        changed = true;
      });
    try {
      await settleLocks();
      assert.equal(changed, false, "the change waits for the signature");
      proceed();
      assert.equal((await signing).version, 1);
      await change;
      assert.equal((await client().get({ id })).contract.status, "outdated");
    } finally {
      proceed();
      await change;
      await restoreCustomer();
    }
  });

  // --- Signing an inspection's report -------------------------------------------

  test("a completed report is signed through its link; a draft or a signed one is not", async () => {
    const id = await reservation();
    assert.equal(
      await codeOf(client().createSigningLink({ id, documentType: "departure_inspection" })),
      "INSPECTION_NOT_SIGNABLE",
    );
    const draftId = await inspection(id, "draft");
    assert.equal(
      await codeOf(client().createSigningLink({ id, documentType: "departure_inspection" })),
      "INSPECTION_NOT_SIGNABLE",
    );
    await louezDb.db
      .update(louezDb.inspections)
      .set({ status: "completed" })
      .where(orm.eq(louezDb.inspections.id, draftId));

    const link = await client(MEMBER).createSigningLink({
      id,
      documentType: "departure_inspection",
    });
    assert.equal(link.inspectionId, draftId);
    await signOnPage(tokenOf(link.url), "report v1");

    const [report] = await signedRows(id);
    assert.equal(report?.type, "departure_inspection");
    assert.equal(report?.inspectionId, draftId);
    assert.equal(report?.initiatedByUserId, MEMBER);
    const signedInspection = await inspectionRow(draftId);
    assert.equal(signedInspection?.status, "signed");
    assert.equal(signedInspection?.customerSignature, PNG);
    assert.equal(signedInspection?.signatureIp, "203.0.113.7");
    assert.equal(report?.number, signedInspection?.reportNumber);
    assert.match(report?.number ?? "", /^EDL-\d{4}-0001$/);

    assert.equal(
      await codeOf(client().createSigningLink({ id, documentType: "departure_inspection" })),
      "INSPECTION_NOT_SIGNABLE",
    );
    // The contract is another document: its link is its own.
    assert.equal(
      (await client().createSigningLink({ id, documentType: "contract" })).status,
      "active",
    );
  });

  test("a report changed while the page was open refuses the signature with DOCUMENT_STALE", async () => {
    const id = await reservation();
    const inspectionId = await inspection(id);
    const link = await client().createSigningLink({ id, documentType: "departure_inspection" });

    await louezDb.db
      .update(louezDb.inspectionItems)
      .set({ overallCondition: "damaged" })
      .where(orm.eq(louezDb.inspectionItems.inspectionId, inspectionId));

    assert.equal(await codeOf(signOnPage(tokenOf(link.url), "stale")), "DOCUMENT_STALE");
    assert.equal((await signedRows(id)).length, 0);
  });

  test("a signed report reopened is corrected and signed as version 2; version 1 stays", async () => {
    const id = await reservation();
    const inspectionId = await inspection(id);
    await signOnPage(
      tokenOf((await client().createSigningLink({ id, documentType: "departure_inspection" })).url),
      "report v1",
    );
    const signed = await inspectionRow(inspectionId);
    assert.equal(signed?.status, "signed");

    await inspectionsClient().reopen({ id, inspectionType: "departure" });
    const reopened = await inspectionRow(inspectionId);
    assert.equal(reopened?.status, "draft");
    assert.equal(reopened?.customerSignature, null);
    assert.equal(reopened?.signedAt, null);
    assert.equal(reopened?.reportNumber, signed?.reportNumber, "the report keeps its number");
    // A draft is not signed.
    assert.equal(
      await codeOf(client().createSigningLink({ id, documentType: "departure_inspection" })),
      "INSPECTION_NOT_SIGNABLE",
    );

    // Corrected, then completed again: a link opens for version 2. Reopened
    // meanwhile, its link closes.
    await louezDb.db
      .update(louezDb.inspectionItems)
      .set({ overallCondition: "damaged", notes: "Scratch on the hull" })
      .where(orm.eq(louezDb.inspectionItems.inspectionId, inspectionId));
    const complete = () =>
      louezDb.db
        .update(louezDb.inspections)
        .set({ status: "completed" })
        .where(orm.eq(louezDb.inspections.id, inspectionId));
    await complete();
    const closed = await client().createSigningLink({ id, documentType: "departure_inspection" });
    assert.equal(closed.documentVersion, 2);
    await inspectionsClient().reopen({ id, inspectionType: "departure" });
    assert.equal((await client().getSigningLink({ id, linkId: closed.id })).status, "revoked");
    await complete();

    const link = await client().createSigningLink({ id, documentType: "departure_inspection" });
    await signOnPage(tokenOf(link.url), "report v2");
    const versions = await signedRows(id);
    assert.deepEqual(
      versions.map((row) => [row.version, row.fileUrl, row.number]),
      [
        [1, pdf("report v1"), signed?.reportNumber],
        [2, pdf("report v2"), signed?.reportNumber],
      ],
    );
    assert.notEqual(versions[0]?.contentHash, versions[1]?.contentHash);
    assert.equal((await inspectionRow(inspectionId))?.status, "signed");
    // Version 1 downloads as it was signed.
    const v1 = versions[0];
    assert.ok(v1);
    assert.equal(
      (await client().getSignedDocument({ id, documentId: v1.id })).contentBase64,
      Buffer.from("report v1").toString("base64"),
    );
  });

  test("a report signed before signed reports were kept: reopened, its signature stays as version 1", async () => {
    const id = await reservation();
    const inspectionId = await inspection(id);
    const legacySignedAt = new Date("2031-04-02T08:30:00.000Z");
    await louezDb.db
      .update(louezDb.inspections)
      .set({
        status: "signed",
        customerSignature: PNG,
        signedAt: legacySignedAt,
        signatureIp: "192.0.2.44",
      })
      .where(orm.eq(louezDb.inspections.id, inspectionId));

    await inspectionsClient().reopen({ id, inspectionType: "departure" });
    const reopened = await inspectionRow(inspectionId);
    assert.equal(reopened?.status, "draft");
    assert.equal(reopened?.customerSignature, null);
    // Its only record, kept on the inspection: the drawn signature, its date and address.
    assert.deepEqual(reopened?.legacySignature, {
      version: 1,
      signedAt: legacySignedAt.toISOString(),
      signatureIp: "192.0.2.44",
      image: PNG,
    });
    const [activity] = await louezDb.db
      .select()
      .from(louezDb.reservationActivity)
      .where(
        orm.and(
          orm.eq(louezDb.reservationActivity.reservationId, id),
          orm.eq(louezDb.reservationActivity.activityType, "inspection_reopened"),
        ),
      );
    assert.equal(activity?.userId, OWNER);
    assert.deepEqual(activity?.metadata, {
      inspectionId,
      documentType: "departure_inspection",
      unkeptVersion: 1,
      unkeptSignedAt: legacySignedAt.toISOString(),
    });
    // The reservation's history says so, its PDF not kept.
    const history = (await client().get({ id })).activity.find(
      (entry) => entry.activityType === "inspection_reopened",
    );
    assert.equal(history?.metadata?.unkeptVersion, 1);

    const complete = () =>
      louezDb.db
        .update(louezDb.inspections)
        .set({ status: "completed" })
        .where(orm.eq(louezDb.inspections.id, inspectionId));
    await complete();
    const link = await client().createSigningLink({ id, documentType: "departure_inspection" });
    assert.equal(link.documentVersion, 2, "version 1 is the signature set aside");
    await signOnPage(tokenOf(link.url), "report v2");
    assert.deepEqual(
      (await signedRows(id)).map((row) => [row.version, row.fileUrl]),
      [[2, pdf("report v2")]],
    );

    // Reopened again, its signature of version 2 is kept as signed: nothing more is set aside.
    await inspectionsClient().reopen({ id, inspectionType: "departure" });
    assert.equal((await inspectionRow(inspectionId))?.legacySignature?.version, 1);
    await complete();
    assert.equal(
      (await client().createSigningLink({ id, documentType: "departure_inspection" }))
        .documentVersion,
      3,
    );
  });

  test("reopening a report closes its open links, whether the dashboard or an API key asks", async () => {
    const writer = await apiKeyContext({
      reservations: "write",
      products: "none",
      customers: "read",
      categories: "none",
      payments: "none",
      analytics: "none",
      settings: "none",
    });
    for (const context of [session(), writer]) {
      const id = await reservation();
      await inspection(id);
      const link = await client().createSigningLink({ id, documentType: "departure_inspection" });
      assert.deepEqual(
        await inspectionsClient(context).reopen({ id, inspectionType: "departure" }),
        {
          ok: true,
        },
      );
      assert.equal((await client().getSigningLink({ id, linkId: link.id })).status, "revoked");
      assert.equal(await codeOf(signOnPage(tokenOf(link.url))), "SIGNING_LINK_CLOSED");
      assert.equal(
        await codeOf(inspectionsClient(context).reopen({ id, inspectionType: "return" })),
        "INSPECTION_NOT_FOUND",
      );
    }
    const reader = await apiKeyContext({
      reservations: "read",
      products: "none",
      customers: "read",
      categories: "none",
      payments: "none",
      analytics: "none",
      settings: "none",
    });
    const id = await reservation();
    await inspection(id);
    assert.equal(
      await codeOf(inspectionsClient(reader).reopen({ id, inspectionType: "departure" })),
      "PERMISSION_DENIED",
      "it needs reservations write",
    );
  });
});

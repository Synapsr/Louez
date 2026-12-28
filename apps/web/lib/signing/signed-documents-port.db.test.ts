import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, test } from "node:test";

import sharp from "sharp";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { useStoredImages } from "@/lib/pdf/stored-images.fixtures";

// A signed document's fingerprint and its PDF come from one snapshot, read
// from the database as it stands: the lines its insurance covers and each
// photo's version are in it, a custom field the contract does not print is
// not, and a report is never rendered to sign without one of its photos.
// Storage is a map; the database is real.

const { stored } = useStoredImages();

// tsx loads the API's modules as CommonJS, as the app does.
const require = createRequire(import.meta.url);

const STORE = "store_signed_port";
const CUSTOMER = "cus_signed_port";
const OWNER = "usr_signed_port";
const PHOTOS = `${STORE}/inspections`;

describe("the documents a customer signs (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orm: typeof import("drizzle-orm");
  let snapshot: typeof import("./document-snapshot");
  let port: typeof import("./signed-documents-port");
  let inspectionPdf: typeof import("@/lib/pdf/generate-inspection");
  let documentRoute: typeof import("@/app/sign/[token]/document/route");
  let terms: typeof import("@louez/api/services/contract-terms");
  let links: typeof import("@louez/api/services/signing-links");
  let testUrls: typeof import("@louez/api/platform/test-urls");
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}_${++counter}`;

  before(async () => {
    process.env.S3_PUBLIC_URL = "/files";
    database = await createTestDatabase("signed_documents_port");
    louezDb = await import("@louez/db");
    orm = await import("drizzle-orm");
    snapshot = await import("./document-snapshot");
    port = await import("./signed-documents-port");
    inspectionPdf = await import("@/lib/pdf/generate-inspection");
    documentRoute = await import("@/app/sign/[token]/document/route");
    terms = require("@louez/api/services/contract-terms");
    links = require("@louez/api/services/signing-links");
    testUrls = require("@louez/api/platform/test-urls");

    await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@signed-port.test" });
    await louezDb.db.insert(louezDb.stores).values({
      id: STORE,
      userId: OWNER,
      name: "Brest Surf",
      slug: "signed-port",
    });
    await louezDb.db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "ada@example.com",
      firstName: "Ada",
      lastName: "Lovelace",
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  /** A confirmed reservation with one line of a product of the store. */
  async function reservation(
    insurance: { tulipContractId: string | null } = { tulipContractId: null },
  ) {
    const productId = nextId("prd");
    await louezDb.db.insert(louezDb.products).values({
      id: productId,
      storeId: STORE,
      name: "Surf",
      price: "10.00",
      pricingMode: "day",
      quantity: 5,
    });
    const id = nextId("res");
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId: CUSTOMER,
      number: id,
      status: "confirmed",
      startDate: new Date("2031-05-10T09:00:00.000Z"),
      endDate: new Date("2031-05-12T09:00:00.000Z"),
      subtotalAmount: "10.00",
      depositAmount: "0.00",
      totalAmount: "10.00",
      tulipContractId: insurance.tulipContractId,
      tulipContractStatus: insurance.tulipContractId ? "created" : null,
    });
    const itemId = nextId("itm");
    await louezDb.db.insert(louezDb.reservationItems).values({
      id: itemId,
      reservationId: id,
      productId,
      quantity: 1,
      unitPrice: "10.00",
      depositPerUnit: "0.00",
      totalPrice: "10.00",
      productSnapshot: { name: "Surf", description: null, images: [] },
    });
    return { id, productId, itemId };
  }

  const contractOf = (reservationId: string) => ({ type: "contract" as const, reservationId });

  test("a contract's insured lines are read with the rest of its snapshot", async () => {
    const { id, productId } = await reservation({ tulipContractId: "tc_signed_port" });
    const target = contractOf(id);

    const uncovered = await port.signedDocumentsPort.render(target, {
      locale: "fr",
      signature: { signedAt: new Date(), method: "account", ip: null, drawn: null },
    });
    assert.ok(uncovered);
    assert.equal(await snapshot.documentFingerprint(louezDb.db, target), uncovered.contentHash);

    // The product mapped to the insurer since: the contract prints the line insured.
    await louezDb.db
      .insert(louezDb.productsTulip)
      .values({ id: nextId("tlp"), productId, tulipProductId: "tp_surf" });
    const read = await snapshot.readDocumentSnapshot(louezDb.db, target);
    assert.equal(read?.type, "contract");
    assert.deepEqual(
      read?.type === "contract" ? read.content.items.map((item) => item.insured) : null,
      [true],
    );
    const covered = await port.signedDocumentsPort.render(target, {
      locale: "fr",
      signature: { signedAt: new Date(), method: "account", ip: null, drawn: null },
    });
    assert.ok(covered);
    assert.notEqual(covered.contentHash, uncovered.contentHash, "a signature never covers both");
    assert.equal(await snapshot.documentFingerprint(louezDb.db, target), covered.contentHash);
  });

  test("a contract holds the late fee rule of its reservation, and nothing of it without one", async () => {
    const { id } = await reservation();
    const target = contractOf(id);
    const contentOf = async () => {
      const read = await snapshot.readDocumentSnapshot(louezDb.db, target);
      assert.ok(read?.type === "contract");
      return read.content;
    };
    // A contract holds nothing before it has its number.
    await louezDb.db
      .update(louezDb.reservations)
      .set({ contractNumber: id })
      .where(orm.eq(louezDb.reservations.id, id));
    // Its fingerprint is the one it had before late fees existed.
    assert.ok(!("lateFeeRule" in (await contentOf())));
    const without = await snapshot.documentFingerprint(louezDb.db, target);

    const lateFeeRule = {
      method: "fixed_per_day",
      amount: "15.00",
      graceMinutes: 60,
      cap: null,
    } as const;
    await louezDb.db
      .update(louezDb.reservations)
      .set({ lateFeeRule })
      .where(orm.eq(louezDb.reservations.id, id));
    assert.deepEqual((await contentOf()).lateFeeRule, lateFeeRule);
    assert.notEqual(await snapshot.documentFingerprint(louezDb.db, target), without);
  });

  test("a custom field the contract does not print never changes what is signed", async () => {
    const { id } = await reservation();
    const target = contractOf(id);
    const field = async (key: string, showOnContract: boolean, value: string) => {
      const definitionId = nextId("cfd");
      await louezDb.db.insert(louezDb.customerFieldDefinitions).values({
        id: definitionId,
        storeId: STORE,
        key: `${key}_${counter}`,
        label: key,
        type: "text",
        section: "",
        showOnContract,
      });
      await louezDb.db.insert(louezDb.customerFieldValues).values({
        id: nextId("cfv"),
        storeId: STORE,
        customerId: CUSTOMER,
        definitionId,
        value,
      });
      return (next: string) =>
        louezDb.db
          .update(louezDb.customerFieldValues)
          .set({ value: next })
          .where(orm.eq(louezDb.customerFieldValues.definitionId, definitionId));
    };
    const setInternal = await field("internal_note", false, "Pays late");
    const setLicence = await field("licence", true, "B-123");
    // Rendered once to sign: numbered, as a contract shown is.
    assert.ok(
      await port.signedDocumentsPort.render(target, {
        locale: "fr",
        signature: { signedAt: new Date(), method: "account", ip: null, drawn: null },
      }),
    );
    const signed = {
      content: await snapshot.documentFingerprint(louezDb.db, target),
      terms: await terms.readContractTermsHash(id),
    };
    assert.ok(signed.content && signed.terms);

    await setInternal("Pays on time");
    assert.deepEqual(
      {
        content: await snapshot.documentFingerprint(louezDb.db, target),
        terms: await terms.readContractTermsHash(id),
      },
      signed,
      "an internal note is not part of the contract",
    );

    await setLicence("B-456");
    assert.notEqual(await snapshot.documentFingerprint(louezDb.db, target), signed.content);
    assert.notEqual(await terms.readContractTermsHash(id), signed.terms);
  });

  /** A completed departure inspection of a new reservation, with one photo per key. */
  async function inspection(keys: string[]) {
    const { id: reservationId, itemId } = await reservation();
    const inspectionId = nextId("ins");
    await louezDb.db.insert(louezDb.inspections).values({
      id: inspectionId,
      storeId: STORE,
      reservationId,
      type: "departure",
      status: "completed",
    });
    const inspectionItemId = nextId("iit");
    await louezDb.db.insert(louezDb.inspectionItems).values({
      id: inspectionItemId,
      inspectionId,
      reservationItemId: itemId,
      productSnapshot: { name: "Surf" },
      overallCondition: "good",
    });
    for (const [displayOrder, key] of keys.entries()) {
      await louezDb.db.insert(louezDb.inspectionPhotos).values({
        id: nextId("pho"),
        inspectionItemId,
        photoKey: key,
        photoUrl: `/files/${key}`,
        displayOrder,
      });
    }
    return {
      inspectionItemId,
      target: { type: "departure_inspection" as const, reservationId, inspectionId },
    };
  }

  const photo = () =>
    sharp({ create: { width: 40, height: 30, channels: 3, background: { r: 20, g: 90, b: 160 } } })
      .jpeg()
      .toBuffer();

  test("a report's photo taken again is another version of the report", async () => {
    stored.set(`${PHOTOS}/board.jpg`, await photo());
    const { inspectionItemId, target } = await inspection([`${PHOTOS}/board.jpg`]);
    const first = await inspectionPdf.renderInspectionToSign(target, {
      locale: "fr",
      signature: null,
    });
    assert.ok(first);
    assert.equal(await snapshot.documentFingerprint(louezDb.db, target), first.contentHash);

    // Saved again under the same name: another row, so another fingerprint.
    await louezDb.db
      .delete(louezDb.inspectionPhotos)
      .where(orm.eq(louezDb.inspectionPhotos.inspectionItemId, inspectionItemId));
    await louezDb.db.insert(louezDb.inspectionPhotos).values({
      id: nextId("pho"),
      inspectionItemId,
      photoKey: `${PHOTOS}/board.jpg`,
      photoUrl: `/files/${PHOTOS}/board.jpg`,
      displayOrder: 0,
    });
    assert.notEqual(await snapshot.documentFingerprint(louezDb.db, target), first.contentHash);
  });

  test("a report whose photo cannot be read is never rendered to sign, and its link says so", async () => {
    stored.set(`${PHOTOS}/deck.jpg`, await photo());
    const { target } = await inspection([`${PHOTOS}/deck.jpg`]);
    const link = await links.createSigningLink(
      {
        storeId: STORE,
        userId: OWNER,
        storeLocale: "fr",
        urls: testUrls.createTestUrls(),
        documents: { fingerprint: snapshot.documentFingerprint },
      },
      { reservationId: target.reservationId, documentType: "departure_inspection" },
    );
    const token = link.url.slice(link.url.lastIndexOf("/") + 1);
    const read = () =>
      documentRoute.GET(new Request(`https://louez.test/sign/${token}/document`), {
        params: Promise.resolve({ token }),
      });

    const readable = await read();
    assert.equal(readable.status, 200);
    assert.equal(readable.headers.get("content-type"), "application/pdf");

    stored.delete(`${PHOTOS}/deck.jpg`);
    await assert.rejects(
      inspectionPdf.renderInspectionToSign(target, { locale: "fr", signature: null }),
      inspectionPdf.ReportPhotoUnreadable,
    );
    const refused = await read();
    assert.equal(refused.status, 409);
    assert.deepEqual(await refused.json(), { code: "DOCUMENT_UNAVAILABLE" });

    // Its report as it stands still downloads, the photo marked unavailable.
    const report = await inspectionPdf.getInspectionReportPdf(target.inspectionId, "fr");
    assert.equal(report?.buffer.subarray(0, 5).toString(), "%PDF-");
  });
});

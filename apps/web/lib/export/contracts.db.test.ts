import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { strFromU8, unzipSync } from "fflate";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// The contracts' archive, on a migrated database: every version a customer
// signed, its bytes as stored and its number in its name, never the contract
// rendered again since; the contract as it stands only for a reservation with
// no signed version. The rendering stands in: it answers a PDF that names the
// reservation, and records whom it was asked for.

const RENDERED_KEY = "__louezContractExportRendered";
const STUBS: Record<string, string> = {
  "@/lib/pdf/generate": `export async function generateContract({ reservationId }) {
  globalThis[${JSON.stringify(RENDERED_KEY)}].push(reservationId);
  return { fileUrl: "data:application/pdf;base64," + Buffer.from("%PDF-1.4 current " + reservationId).toString("base64") };
}
`,
};
const STUB_SCHEME = "louez-contract-export-test:";
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: { parentURL?: string },
    next: (specifier: string, context: unknown) => unknown,
  ) {
    const parent = context.parentURL ? decodeURIComponent(context.parentURL) : "";
    if (parent.endsWith("/lib/export/contracts.ts") && specifier in STUBS) {
      return { shortCircuit: true, url: `${STUB_SCHEME}${specifier}` };
    }
    return next(specifier, context);
  },
  load(url: string, context: unknown, next: (url: string, context: unknown) => unknown) {
    if (!url.startsWith(STUB_SCHEME)) return next(url, context);
    return { shortCircuit: true, format: "module", source: STUBS[url.slice(STUB_SCHEME.length)] };
  },
});

const rendered: string[] = [];
Reflect.set(globalThis, RENDERED_KEY, rendered);

const STORE = "store_contract_export";
const SIGNED = "res_export_signed";
const UNSIGNED = "res_export_unsigned";

/** A PDF data URL whose bytes carry `label`, to tell the files apart. */
const pdf = (label: string) =>
  `data:application/pdf;base64,${Buffer.from(`%PDF-1.4 ${label}`).toString("base64")}`;

describe("the contracts' archive (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let exporter: typeof import("./contracts");

  before(async () => {
    database = await createTestDatabase("contract_export");
    louezDb = await import("@louez/db");
    exporter = await import("./contracts");

    await louezDb.db
      .insert(louezDb.stores)
      .values({ id: STORE, userId: "user_contract_export", name: "Shop", slug: "shop-export" });
    const reservation = (id: string) => ({
      id,
      storeId: STORE,
      customerId: "cus_contract_export",
      number: id === SIGNED ? "R-001" : "R-002",
      status: "confirmed" as const,
      startDate: new Date("2031-05-10T09:00:00Z"),
      endDate: new Date("2031-05-12T09:00:00Z"),
      subtotalAmount: "10.00",
      depositAmount: "0.00",
      totalAmount: "10.00",
    });
    await louezDb.db
      .insert(louezDb.reservations)
      .values([reservation(SIGNED), reservation(UNSIGNED)]);
    const contract = (
      id: string,
      reservationId: string,
      label: string,
      version: number | null,
    ) => ({
      id,
      reservationId,
      type: "contract" as const,
      number: `C-${reservationId}`,
      fileUrl: pdf(label),
      fileName: `contrat-${reservationId}.pdf`,
      ...(version === null
        ? {}
        : {
            version,
            signedAt: new Date(`2031-05-0${version}T09:00:00Z`),
            signerName: "Ada Lovelace",
            signatureMethod: "signing_link" as const,
          }),
    });
    await louezDb.db.insert(louezDb.documents).values([
      // The working copy, a draft again since the extension signed as v2 asked for v3.
      contract("doc_export_draft", SIGNED, "draft", null),
      contract("doc_export_v1", SIGNED, "v1", 1),
      contract("doc_export_v2", SIGNED, "v2", 2),
      // Another document of the reservation, signed too.
      {
        id: "doc_export_inspection",
        reservationId: SIGNED,
        type: "departure_inspection",
        number: "I-1",
        fileUrl: pdf("inspection"),
        fileName: "inspection.pdf",
        version: 1,
        signedAt: new Date("2031-05-10T09:00:00Z"),
        signatureMethod: "in_store",
      },
    ]);
  });

  after(async () => {
    Reflect.deleteProperty(globalThis, RENDERED_KEY);
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  /** The archive's files, by name, as text. */
  async function archiveOf(locale: "fr" | "en"): Promise<Record<string, string>> {
    const stream = exporter.createContractArchiveStream({
      storeId: STORE,
      reservations: [
        { id: SIGNED, number: "R-001" },
        { id: UNSIGNED, number: "R-002" },
      ],
      locale,
    });
    const zip = new Uint8Array(await new Response(stream).arrayBuffer());
    return Object.fromEntries(
      Object.entries(unzipSync(zip)).map(([name, bytes]) => [name, strFromU8(bytes)]),
    );
  }

  test("every signed version as it was signed, and the current contract of a reservation never signed", async () => {
    rendered.length = 0;

    assert.deepEqual(await archiveOf("fr"), {
      "contrat-R-001-v1.pdf": "%PDF-1.4 v1",
      "contrat-R-001-v2.pdf": "%PDF-1.4 v2",
      "contrat-R-002.pdf": `%PDF-1.4 current ${UNSIGNED}`,
    });
    assert.deepEqual(rendered, [UNSIGNED], "only the reservation with no signed version renders");
  });

  test("names the files in the export's language", async () => {
    assert.deepEqual(Object.keys(await archiveOf("en")).sort(), [
      "contract-R-001-v1.pdf",
      "contract-R-001-v2.pdf",
      "contract-R-002.pdf",
    ]);
  });
});

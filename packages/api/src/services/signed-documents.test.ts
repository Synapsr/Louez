import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mock, test } from "node:test";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils", "@louez/validations"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

const { contractStateOf } = await import("./signed-documents");
const { contractTermsHash } = await import("./contract-terms");
const { inspectionContentHash } = await import("./inspection-content");

// What a signature covers, and what it leaves the contract in: unsigned,
// signed, or changed since it was signed (outdated), with the version the
// next signature makes.

const terms = {
  number: "R-1042",
  startDate: new Date("2031-05-10T09:00:00.000Z"),
  endDate: new Date("2031-05-12T09:00:00.000Z"),
  pickupDayUnbilled: false,
  currency: "EUR",
  subtotalAmount: "40.00",
  depositAmount: "100.00",
  totalAmount: "40.00",
  deliveryFee: null,
  discountAmount: null,
  subtotalExclTax: null,
  taxAmount: null,
  taxRate: null,
  taxDisplayMode: null,
  tulipInsuranceAmount: null,
  outboundMethod: "store",
  returnMethod: "store",
  deliveryAddress: null,
  deliveryCity: null,
  deliveryPostalCode: null,
  returnAddress: null,
  returnCity: null,
  returnPostalCode: null,
  pickupLocationSnapshot: null,
  returnLocationSnapshot: null,
  items: [
    {
      id: "b",
      quantity: 1,
      unitPrice: "20.00",
      totalPrice: "40.00",
      productSnapshot: { name: "Kayak" },
    },
    {
      id: "a",
      quantity: 2,
      unitPrice: "5.00",
      totalPrice: "0.00",
      productSnapshot: { name: "Paddle" },
    },
  ],
};

test("the terms' fingerprint follows the terms, never the order of the lines", () => {
  const hash = contractTermsHash(terms);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(contractTermsHash({ ...terms, items: [...terms.items].reverse() }), hash);
  assert.notEqual(
    contractTermsHash({ ...terms, endDate: new Date("2031-05-13T09:00:00.000Z") }),
    hash,
    "an extension",
  );
  assert.notEqual(contractTermsHash({ ...terms, totalAmount: "45.00" }), hash, "a new price");
  assert.notEqual(
    contractTermsHash({
      ...terms,
      items: [
        ...terms.items,
        {
          id: "c",
          quantity: 1,
          unitPrice: "3.00",
          totalPrice: "3.00",
          productSnapshot: { name: "Helmet" },
        },
      ],
    }),
    hash,
    "a new line",
  );
});

test("a report's fingerprint follows its findings, never the order of its items or photos", () => {
  const report = {
    type: "departure",
    notes: null,
    hasDamage: false,
    damageDescription: null,
    estimatedDamageCost: null,
    items: [
      {
        id: "i1",
        productSnapshot: { name: "Kayak", unitIdentifier: "K-1" },
        overallCondition: "good",
        notes: null,
        photos: [
          { id: "p2", photoKey: "b.webp", caption: null },
          { id: "p1", photoKey: "a.webp", caption: "Hull" },
        ],
      },
    ],
  };
  const hash = inspectionContentHash(report);
  const [item] = report.items;
  assert.ok(item);
  assert.equal(
    inspectionContentHash({ ...report, items: [{ ...item, photos: [...item.photos].reverse() }] }),
    hash,
  );
  assert.notEqual(
    inspectionContentHash({ ...report, items: [{ ...item, overallCondition: "damaged" }] }),
    hash,
  );
  assert.notEqual(inspectionContentHash({ ...report, notes: "Scratch" }), hash);
});

const signedAt = new Date("2031-05-01T10:00:00.000Z");
const version = (n: number, contentHash: string, at = signedAt) => ({
  id: `doc_${n}`,
  type: "contract" as const,
  inspectionId: null,
  version: n,
  contentHash,
  locale: "fr",
  fileName: "contrat.pdf",
  signedAt: at,
  signerName: "Ada Lovelace",
  signatureMethod: "signing_link" as const,
  signingLinkId: "link",
  initiatedBy: null,
});

test("unsigned, the next signature makes the version after the newest one", () => {
  assert.deepEqual(contractStateOf({ signedAt: null, signedTermsHash: null }, "h1", null), {
    status: "unsigned",
    version: 1,
    contentHash: "h1",
    signedDocument: null,
    awaitsFreeze: false,
  });
  // Signed once, the signature taken back: version 2 comes next, beside 1.
  const state = contractStateOf({ signedAt: null, signedTermsHash: null }, "h1", version(1, "h0"));
  assert.equal(state.version, 2);
});

test("signed and frozen: signed while the terms hold, outdated once they change", () => {
  const signature = { signedAt, signedTermsHash: "h1" };
  const current = contractStateOf(signature, "h1", version(1, "h1"));
  assert.equal(current.status, "signed");
  assert.equal(current.version, 1);
  assert.equal(current.signedDocument?.id, "doc_1");

  const changed = contractStateOf(signature, "h2", version(1, "h1"));
  assert.equal(changed.status, "outdated");
  assert.equal(changed.version, 2, "the next signature makes version 2");
  assert.equal(changed.signedDocument?.version, 1);
});

test("signed, not frozen yet: signed when the recorded terms are today's, the freeze still to make", () => {
  const recorded = contractStateOf({ signedAt, signedTermsHash: "h1" }, "h1", null);
  assert.deepEqual(
    { status: recorded.status, version: recorded.version, awaitsFreeze: recorded.awaitsFreeze },
    { status: "signed", version: 1, awaitsFreeze: true },
  );
  // A signature from before the fingerprints covers the terms it is read with.
  assert.equal(contractStateOf({ signedAt, signedTermsHash: null }, "h9", null).status, "signed");

  const changed = contractStateOf({ signedAt, signedTermsHash: "h1" }, "h2", null);
  assert.equal(changed.status, "outdated");
  assert.equal(changed.awaitsFreeze, false, "nothing to freeze: the terms are not the signed ones");

  // An older version frozen, the newer signature not yet.
  const newer = new Date("2031-05-02T10:00:00.000Z");
  const pending = contractStateOf(
    { signedAt: newer, signedTermsHash: "h2" },
    "h2",
    version(1, "h1"),
  );
  assert.deepEqual(
    { status: pending.status, version: pending.version, awaitsFreeze: pending.awaitsFreeze },
    { status: "signed", version: 2, awaitsFreeze: true },
  );
});

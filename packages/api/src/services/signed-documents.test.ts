import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mock, test } from "node:test";

import type { LegacySignedTerms } from "@louez/db";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils", "@louez/validations"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

const { contractStateOf } = await import("./signed-documents");
const { contractTermsHash, legacyTermsOf, sameLegacyTerms } = await import("./contract-terms");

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
  customer: {
    firstName: "Ada",
    lastName: "Lovelace",
    address: "12 quai du Rhône",
    city: "Lyon",
    postalCode: "69002",
    billing: {
      customerType: "individual" as const,
      companyName: null,
      companyNumber: null,
      companyNumberScheme: null,
      vatNumber: null,
    },
    fields: { licence: "B-123" },
  },
  itemDetails: [
    { itemId: "b", unitIndex: 1, participantName: "Grace", values: { size: "M" } },
    { itemId: "b", unitIndex: 0, participantName: "Ada", values: { size: "S" } },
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

test("the terms cover who rents and what was recorded of each unit, never in what order", () => {
  const hash = contractTermsHash(terms);
  assert.equal(
    contractTermsHash({ ...terms, itemDetails: [...terms.itemDetails].reverse() }),
    hash,
  );
  assert.notEqual(
    contractTermsHash({
      ...terms,
      customer: {
        ...terms.customer,
        billing: { ...terms.customer.billing, customerType: "business", companyName: "LUMY" },
      },
    }),
    hash,
    "billed to a company",
  );
  assert.notEqual(
    contractTermsHash({ ...terms, customer: { ...terms.customer, fields: { licence: "B-456" } } }),
    hash,
    "a detail the store asks of the customer",
  );
  assert.notEqual(
    contractTermsHash({
      ...terms,
      itemDetails: [{ itemId: "b", unitIndex: 0, participantName: "Ada", values: { size: "L" } }],
    }),
    hash,
    "a unit's details",
  );
});

const signedAt = new Date("2031-05-01T10:00:00.000Z");
const version = (n: number, contentHash: string | null, at = signedAt) => ({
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

const standing = (hash: string, legacy: LegacySignedTerms = LEGACY) => ({ hash, legacy });

const LEGACY: LegacySignedTerms = {
  start: "2031-05-01 08:00:00",
  end: "2031-05-03 18:00:00",
  currency: "eur",
  amounts: {
    subtotal: "90.00",
    deposit: "300.00",
    total: "90.00",
    deliveryFee: "0.00",
    discount: "0.00",
    subtotalExclTax: null,
    tax: null,
    taxRate: null,
    insurance: null,
  },
  outbound: { method: "store", address: null, city: null, postalCode: null },
  return: { method: "store", address: null, city: null, postalCode: null },
  items: [
    { id: "item_b", quantity: 1, unitPrice: "40.00", totalPrice: "40.00" },
    { id: "item_a", quantity: 1, unitPrice: "50.00", totalPrice: "50.00" },
  ],
  customer: { firstName: "Ada", lastName: "Lovelace", address: null, city: null, postalCode: null },
};

const unsigned = { signedAt: null, signedTermsHash: null, legacySignedTerms: null };

test("unsigned, the next signature makes the version after the newest one", () => {
  assert.deepEqual(contractStateOf(unsigned, standing("h1"), null), {
    status: "unsigned",
    version: 1,
    termsHash: "h1",
    signedDocument: null,
  });
  // Signed once, the signature taken back: version 2 comes next, beside 1.
  const state = contractStateOf(unsigned, standing("h1"), version(1, "h0"));
  assert.equal(state.version, 2);
});

test("signed: signed while the terms hold, outdated once they change", () => {
  const signature = { signedAt, signedTermsHash: "h1", legacySignedTerms: null };
  const current = contractStateOf(signature, standing("h1"), version(1, "d1"));
  assert.equal(current.status, "signed");
  assert.equal(current.version, 1);
  assert.equal(current.signedDocument?.id, "doc_1");

  const changed = contractStateOf(signature, standing("h2"), version(1, "d1"));
  assert.equal(changed.status, "outdated");
  assert.equal(changed.version, 2, "the next signature makes version 2");
  assert.equal(changed.signedDocument?.version, 1);
});

test("a signature recorded before signed versions holds while the terms it stood on do", () => {
  const legacy = { signedAt, signedTermsHash: null, legacySignedTerms: LEGACY };
  // The lines in another order are the same terms; its PDF missing is never made up.
  const held = contractStateOf(
    legacy,
    standing("h9", { ...LEGACY, items: [...LEGACY.items].reverse() }),
    null,
  );
  assert.deepEqual(
    { status: held.status, signedDocument: held.signedDocument },
    { status: "signed", signedDocument: null },
  );
  // Its PDF stored after it, adopted as version 1, is its own.
  const adopted = contractStateOf(legacy, standing("h9"), version(1, null));
  assert.equal(adopted.signedDocument?.version, 1);
  // A newer signature than the newest version owns none of them.
  const newer = new Date("2031-05-02T10:00:00.000Z");
  const unowned = contractStateOf({ ...legacy, signedAt: newer }, standing("h9"), version(1, "d1"));
  assert.equal(unowned.signedDocument, null);
  assert.equal(unowned.version, 2, "it holds number 2, current");
});

test("a signature recorded before signed versions is outdated once its terms change", () => {
  const legacy = { signedAt, signedTermsHash: null, legacySignedTerms: LEGACY };
  const extended = contractStateOf(
    legacy,
    standing("h9", { ...LEGACY, end: "2031-05-04 18:00:00" }),
    version(1, null),
  );
  assert.equal(extended.status, "outdated");
  assert.equal(extended.version, 2, "its next signature makes version 2");
  // Its PDF not kept, it still holds number 1: the next signature is version 2.
  const unkept = contractStateOf(
    legacy,
    standing("h9", { ...LEGACY, amounts: { ...LEGACY.amounts, total: "95.00" } }),
    null,
  );
  assert.deepEqual(
    { status: unkept.status, version: unkept.version },
    { status: "outdated", version: 2 },
  );
  // The terms it stood on not known: nothing says it covers these.
  const unknown = contractStateOf({ ...legacy, legacySignedTerms: null }, standing("h9"), null);
  assert.equal(unknown.status, "outdated");
});

test("the terms an older signature stood on read as migration 0142 stored them", () => {
  const legacy = legacyTermsOf(terms);
  assert.equal(legacy.start, "2031-05-10 09:00:00");
  assert.equal(legacy.end, "2031-05-12 09:00:00");
  assert.deepEqual(legacy.customer, {
    firstName: "Ada",
    lastName: "Lovelace",
    address: "12 quai du Rhône",
    city: "Lyon",
    postalCode: "69002",
  });
  assert.ok(
    sameLegacyTerms(legacy, legacyTermsOf({ ...terms, items: [...terms.items].reverse() })),
  );
  assert.ok(
    !sameLegacyTerms(
      legacy,
      legacyTermsOf({ ...terms, endDate: new Date("2031-05-13T09:00:00Z") }),
    ),
    "an extension",
  );
  assert.ok(
    !sameLegacyTerms(
      legacy,
      legacyTermsOf({ ...terms, customer: { ...terms.customer, lastName: "King" } }),
    ),
    "another name",
  );
});

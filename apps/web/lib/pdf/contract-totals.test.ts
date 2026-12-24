import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { isValidElement, type ReactNode } from "react";
import * as nodeModule from "node:module";
import { renderToBuffer } from "@react-pdf/renderer";
import fr from "@/messages/fr.json";

// The contract of a delivered reservation, tax included: its totals read in
// the order they add up, and the document renders.

const fixtureDirectory = mkdtempSync(join(tmpdir(), "louez-contract-totals-test-"));
const fixturePath = join(fixtureDirectory, "env.cjs");
writeFileSync(
  fixturePath,
  "exports.env = { NEXT_PUBLIC_APP_URL: 'https://example.invalid', NEXT_PUBLIC_APP_DOMAIN: 'example.invalid' };",
);
after(() => rmSync(fixtureDirectory, { recursive: true }));
const registerHooks = Reflect.get(nodeModule, "registerHooks");
if (typeof registerHooks !== "function")
  throw new Error("This test requires Node.js registerHooks");
registerHooks({
  resolve(
    specifier: string,
    context: { parentURL?: string },
    nextResolve: (
      specifier: string,
      context: { parentURL?: string },
    ) => { url: string; shortCircuit?: boolean },
  ) {
    if (specifier === "@/env" || specifier.endsWith("/apps/web/env.ts"))
      return { shortCircuit: true, url: pathToFileURL(fixturePath).href };
    return specifier === "server-only"
      ? { shortCircuit: true, url: "node:module" }
      : nextResolve(specifier, context);
  },
});

const textOf = (node: ReactNode): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
};

const date = new Date("2026-09-08T09:00:00Z");

const contract = async (timezone = "Europe/Paris") => {
  const { ContractDocument } = await import("./contract");
  return ContractDocument({
    store: { slug: "test", name: "Test location", address: "1 quai du Port, 29200 Brest" },
    reservation: {
      number: "TEST",
      startDate: date,
      endDate: date,
      createdAt: date,
      // 390.00 of lines, 10.00 off, 154.24 of delivery: 534.24 tax included.
      subtotalAmount: "390.00",
      discountAmount: "10.00",
      deliveryFee: "154.24",
      totalAmount: "534.24",
      subtotalExclTax: "445.20",
      taxAmount: "89.04",
      taxRate: "20.00",
      taxDisplayMode: "inclusive",
      depositAmount: "500.00",
      outboundMethod: "address",
      deliveryAddress: "5 rue des Goélands",
      deliveryCity: "Quimper",
      deliveryPostalCode: "29000",
      customer: { firstName: "Test", lastName: "Client", email: "test@example.invalid" },
      items: [
        {
          productSnapshot: { name: "Kayak de mer" },
          quantity: 2,
          unitPrice: "195.00",
          totalPrice: "390.00",
        },
      ],
      payments: [],
    },
    document: { number: "TEST", generatedAt: date },
    translations: fr.contract,
    locale: "fr",
    timezone,
  });
};

test("a delivered contract's totals read in the order they add up", async () => {
  const text = (await contract().then(textOf)).replace(/\s+/g, " ");
  let position = -1;
  for (const expected of [
    "Sous-total TTC 390,00 €",
    "Remise -10,00 €",
    "Frais de livraison 154,24 €",
    "Total TTC 534,24 €",
    "dont HT 445,20 €",
    "dont TVA (20%) 89,04 €",
    "Caution 500,00 €",
  ]) {
    const next = text.indexOf(expected, position + 1);
    assert.ok(next > position, `${expected} after the line before it`);
    position = next;
  }
  assert.doesNotMatch(text, /Sous-total HT/);
});

test("the contract's times are read on the store's clock", async () => {
  // 09:00 UTC on 8 September: 11:00 in Paris, 02:00 in Los Angeles.
  assert.match(textOf(await contract()), /11:00/);
  const losAngeles = textOf(await contract("America/Los_Angeles"));
  assert.match(losAngeles, /02:00/);
  assert.doesNotMatch(losAngeles, /09:00|11:00/);
});

test("the delivered contract renders as a PDF", async () => {
  const pdf = await renderToBuffer(await contract());
  assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.ok(pdf.length > 1000);
});

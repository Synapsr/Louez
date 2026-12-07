import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildQuoteRequestHref,
  formatQuoteRequestMessage,
  parseQuoteRequestParams,
} from "./util.quote-request";

const FR_LABELS = {
  intro: "Bonjour, je souhaiterais obtenir un devis pour :",
  product: "Produit",
  quantity: "Quantité",
  period: "Période souhaitée",
};

describe("buildQuoteRequestHref", () => {
  it("encodes product, dates and quantity cleanly", () => {
    const href = buildQuoteRequestHref({
      productSlug: "velo-urbain-1m75",
      productName: "Vélo Urbain Musculaire - 1m75/1m85",
      startDate: new Date("2026-12-08T09:00:00.000Z"),
      endDate: new Date("2026-12-09T17:00:00.000Z"),
      quantity: 2,
    });

    const url = new URL(href, "https://bicyk-land.louez.io");
    assert.equal(url.pathname, "/contact");
    assert.equal(url.searchParams.get("product"), "velo-urbain-1m75");
    assert.equal(url.searchParams.get("productName"), "Vélo Urbain Musculaire - 1m75/1m85");
    assert.equal(url.searchParams.get("from"), "2026-12-08T09:00:00.000Z");
    assert.equal(url.searchParams.get("to"), "2026-12-09T17:00:00.000Z");
    assert.equal(url.searchParams.get("qty"), "2");
  });

  it("omits dates when no period has been chosen yet", () => {
    const href = buildQuoteRequestHref({
      productSlug: "organ-e-bike",
      productName: "Organ E Bike",
      quantity: 1,
    });

    const url = new URL(href, "https://bicyk-land.louez.io");
    assert.equal(url.searchParams.get("from"), null);
    assert.equal(url.searchParams.get("to"), null);
    assert.equal(url.searchParams.get("qty"), "1");
  });
});

describe("parseQuoteRequestParams", () => {
  it("returns null when no product parameter is provided", () => {
    assert.equal(parseQuoteRequestParams({}), null);
    assert.equal(parseQuoteRequestParams({ qty: "2" }), null);
  });

  it("strips angle brackets and control characters from product names", () => {
    const parsed = parseQuoteRequestParams({
      product: "velo-1",
      productName: "<script>alert(1)</script> Vélo\nUrbain",
      qty: "3",
    });

    assert.ok(parsed);
    assert.equal(parsed.productName, "script alert(1) /script Vélo Urbain");
    assert.equal(parsed.quantity, 3);
    assert.equal(parsed.from, null);
    assert.equal(parsed.to, null);
  });

  it("drops invalid or reversed date ranges", () => {
    const parsed = parseQuoteRequestParams({
      product: "velo-1",
      productName: "Vélo 1",
      from: "2026-12-10T09:00:00.000Z",
      to: "2026-12-08T09:00:00.000Z",
    });

    assert.ok(parsed);
    assert.equal(parsed.from, null);
    assert.equal(parsed.to, null);
  });
});

describe("formatQuoteRequestMessage", () => {
  it("builds a clean plain-text message with product, quantity and period", () => {
    const request = parseQuoteRequestParams({
      product: "velo-urbain-1m75",
      productName: "Vélo Urbain - 1m75/1m85",
      from: "2026-12-08T09:00:00.000Z",
      to: "2026-12-09T17:00:00.000Z",
      qty: "2",
    });
    assert.ok(request);

    const message = formatQuoteRequestMessage(request, FR_LABELS, {
      locale: "fr-FR",
      timezone: "Europe/Paris",
    });

    assert.match(message, /^Bonjour, je souhaiterais obtenir un devis pour :/);
    assert.match(message, /- Produit: Vélo Urbain - 1m75\/1m85/);
    assert.match(message, /- Quantité: 2/);
    assert.match(message, /- Période souhaitée: 8 déc\. 2026 – 9 déc\. 2026/);
  });

  it("omits optional lines when dates and quantity are absent", () => {
    const request = parseQuoteRequestParams({ productName: "Organ E Bike" });
    assert.ok(request);

    const message = formatQuoteRequestMessage(request, FR_LABELS, {
      locale: "fr-FR",
      timezone: "Europe/Paris",
    });

    assert.equal(
      message,
      "Bonjour, je souhaiterais obtenir un devis pour :\n- Produit: Organ E Bike",
    );
  });
});

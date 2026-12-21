// The renter's own store on a phone (apps/web/components/storefront): no Louez theme, the shop's
// palette (Cimes & Glisse: #1D4ED8). And the owner's phone, which runs the Louez app.
// CSS px of a 390 × 844 screen; the film zooms it ×2.
import { h } from "../lib/dom.js";
import { icon } from "./icons.js";
import { photo } from "./photo.js";

/** A frameless phone screen (film device): white, 28 px corners (56 at ×2). */
export function phoneScreen({ owner = false } = {}) {
  const viewport = h("div.ph-viewport");
  const el = h(
    "div.ph-screen",
    { class: owner ? "ph-screen--owner theme-lagon" : "ph-screen--store" },
    viewport,
  );
  return { el, viewport };
}

/** The address capsule of the customer's browser: lock + the store's address. */
export function addressCapsule(address) {
  return h("div.ph-capsule-bar", h("div.ph-capsule", icon("lock", 12), h("span", address)));
}

/** The storefront's closed badge (StoreStatusBadge, `failed`, size lg). */
export function closedPill(text) {
  return h("span.st-closed", text);
}

/** The store's home: header, split hero, then a category and its product grid. */
export function storeHome(s) {
  const pill = closedPill(s.closed);
  const header = h(
    "div.st-header",
    h("span.st-logo", s.name),
    h("span.st-header-icons", icon("phone", 18), icon("shopping-bag", 18)),
  );
  const hero = h(
    "div.st-hero",
    photo("ski/hero-2", "st-hero-photo"),
    h("div.st-hero-pill", pill),
    h("h1.st-hero-name", s.name),
    h("p.st-hero-tagline", s.tagline),
  );
  const cards = s.products.map((p) =>
    h(
      "div.st-card",
      photo(p.photo, "st-card-photo"),
      h("div.st-card-title", p.name),
      h("div.st-card-price", h("span.tnum", p.price), h("span.st-card-unit", s.perDay)),
    ),
  );
  const grid = h("div.st-section", h("h2.st-section-title", s.category), h("div.st-grid", cards));
  const content = h("div.st-content", header, hero, grid);
  return { el: content, header, hero, pill, cards, grid };
}

/** The product page's booking area and the sticky bar (booking-panel-view, sticky-booking-bar). */
export function storeProduct(s) {
  const p = s.product;
  const book = h("span.st-book", s.book);
  const bar = h("div.st-sticky", h("span.st-sticky-total.tnum", p.total), book);
  const row = (label, value, cls = "") => h("div.st-row", { class: cls }, h("span", label), value);
  const card = h(
    "div.st-booking",
    h(
      "div.st-field",
      h("span.st-field-label", s.dates),
      h("span.st-field-value", icon("calendar", 16), h("span", p.period)),
    ),
    h(
      "div.st-qty",
      h("span.st-qty-stepper", icon("minus", 14), h("b", "1"), icon("plus", 14)),
      h("span.st-qty-note", p.available),
    ),
    h(
      "div.st-rows",
      row(
        p.subtotalLabel,
        h("span.st-amounts", h("s.tnum", p.subtotalBefore), h("span.tnum", p.subtotal)),
      ),
      row(p.discountLabel, h("span.tnum", p.discount), "is-success"),
      row(s.total, h("span.st-total.tnum", p.total), "is-total"),
      row(h("span.st-deposit", s.deposit, icon("info", 12)), h("span.tnum", p.deposit)),
    ),
  );
  const content = h(
    "div.st-content.st-product",
    photo(p.photo, "st-product-photo"),
    h("div.st-product-category", s.category),
    h("h1.st-product-name", p.name),
    h("div.st-product-price", h("span.tnum", p.price), h("span.st-card-unit", s.perDay)),
    card,
  );
  return { el: content, card, bar, book };
}

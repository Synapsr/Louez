// The shared UI package loads with the classic JSX runtime: the DOM setup gives it React.
import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import test from "node:test";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/fr.json";
import { ReservationItemsCard, type ReservationItemsDisplay } from "./reservation-items-card";

const render = (reservation: ReservationItemsDisplay, rental = 115) =>
  renderToStaticMarkup(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.io",
        NEXT_PUBLIC_APP_DOMAIN: "louez.io",
      })}
    >
      <NextIntlClientProvider locale="fr" timeZone="Europe/Paris" messages={messages}>
        <ReservationItemsCard
          reservation={reservation}
          startDate={new Date("2026-09-22T07:00:00Z")}
          endDate={new Date("2026-09-22T16:00:00Z")}
          storeTimezone="Europe/Paris"
          durationDays={0}
          durationHours={9}
          currency="EUR"
          rental={rental}
          insuredProductIds={new Set(["bike"])}
          renderUnitAssignment={(item) => <button>Affecter {item.id}</button>}
          // The line's pencil opened: its unit assignment shows under it.
          unitEditorItemId="line-1"
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  ).replace(/\s|&nbsp;/g, " ");

const reservation: ReservationItemsDisplay = {
  items: [
    {
      id: "line-1",
      productId: "bike",
      quantity: 2,
      unitPrice: "60",
      totalPrice: "120",
      product: {
        name: "Nom actuel",
        bookingAttributeAxes: [{ key: "size", label: "Taille", position: 0 }],
      },
      productSnapshot: { name: "Vélo réservé", selectedAttributes: { size: "M" } },
    },
  ],
  // 120.00 of lines, 10.00 off, 5.00 of delivery: 115.00 tax included, of which
  // 95.83 before tax and 19.17 of tax, the delivery fee's included.
  subtotalAmount: "120",
  taxDisplayMode: "inclusive",
  subtotalExclTax: "95.83",
  taxAmount: "19.17",
  taxRate: "20",
  discountAmount: "10",
  promoCodeSnapshot: { code: "VELO10" },
  deliveryFee: "5",
  depositAmount: "300",
};

test("the Tulip badge belongs to the insured line, not every copy of a product", () => {
  const bike = reservation.items?.[0];
  assert.ok(bike);
  const html = render({
    ...reservation,
    items: [
      { ...bike, tulipInsured: true },
      { ...bike, id: "line-2", tulipInsured: false },
    ],
  });
  assert.equal(html.split("Assuré Tulip").length - 1, 1);
  assert.ok(
    render({ ...reservation, items: [{ ...bike, tulipInsured: null }] }).includes("Assuré Tulip"),
  );
});

/** Each text appears after the one before it, from the first one on. */
const assertInOrder = (html: string, texts: string[]) => {
  let position = -1;
  for (const text of texts) {
    const next = html.indexOf(text, position + 1);
    assert.ok(next > position, `${text} comes after the text before it (${texts.join(" → ")})`);
    position = next;
  }
};

test("shared reservation card preserves taxes, promotion, delivery, deposit and unit controls", () => {
  const html = render(reservation);
  for (const text of [
    "Vélo réservé",
    "Taille: M",
    "VELO10",
    "95,83",
    "120,00",
    "115,00",
    "300,00",
    "Affecter line-1",
  ])
    assert.ok(html.includes(text), text);
  assert.match(html, /href="\/dashboard\/products\/bike"/);
  assert.doesNotMatch(html, /Nom actuel/);
});

test("the unit price column shows the amount alone, without a unit suffix", () => {
  const html = render(reservation);
  assert.match(html, />60,00 €</);
  assert.doesNotMatch(html, /\/u\b/);
});

test("fixture rows remain unlinked and hide absent billing lines", () => {
  const html = render({
    items: [
      {
        id: "demo",
        productId: null,
        quantity: 1,
        unitPrice: "20",
        totalPrice: "20",
        product: { name: "Vélo" },
      },
    ],
    subtotalAmount: "20",
    taxDisplayMode: null,
    depositAmount: "0",
  });
  assert.doesNotMatch(html, /href=|VELO10|Caution totale|TVA|Sous-total/);
  assert.match(html, />Total</);
});

test("no tax: the rental subtotal, the discount and the delivery fee make the total", () => {
  const html = render({
    ...reservation,
    subtotalExclTax: null,
    taxAmount: null,
    taxRate: null,
  });
  assertInOrder(html, [
    "Sous-total location",
    ">120,00",
    "Réduction promo",
    ">-10,00",
    "Frais de livraison",
    ">5,00",
    ">Total<",
    ">115,00",
    "Caution totale",
    ">300,00",
  ]);
  assert.doesNotMatch(html, /TVA|HT|TTC/);
});

test("prices with tax: the delivery fee comes before the total, the tax it includes after", () => {
  assertInOrder(render(reservation), [
    "Sous-total TTC",
    ">120,00",
    "Réduction promo",
    ">-10,00",
    "Frais de livraison",
    ">5,00",
    "Total TTC",
    ">115,00",
    "dont HT",
    ">95,83",
    "dont TVA (20,00%)",
    ">19,17",
    "Caution totale",
    ">300,00",
  ]);
});

test("prices before tax: the stored subtotal is shown once, before tax, never as tax included", () => {
  // 140.00 before tax, 10.00 off, 5.00 of delivery: 135.00 before tax, 27.00 of tax, 162.00.
  const html = render(
    {
      ...reservation,
      subtotalAmount: "140",
      subtotalExclTax: "135",
      taxAmount: "27",
      taxDisplayMode: "exclusive",
    },
    162,
  );
  assertInOrder(html, [
    "Sous-total HT",
    ">140,00",
    "Réduction promo",
    ">-10,00",
    "Frais de livraison",
    ">5,00",
    "Total HT",
    ">135,00",
    "TVA (20,00%)",
    ">27,00",
    "Total TTC",
    ">162,00",
    "Caution totale",
  ]);
  assert.doesNotMatch(html, /Sous-total TTC|dont/);
});

test("no rate named when a product's own rate makes the tax another one", () => {
  // The store's rate is 20 %, the product is taxed at 5 %: 100.00 + 5.00.
  const html = render(
    {
      ...reservation,
      subtotalAmount: "100",
      subtotalExclTax: "100",
      taxAmount: "5",
      discountAmount: null,
      deliveryFee: null,
      taxDisplayMode: "exclusive",
    },
    105,
  );
  assertInOrder(html, ["Sous-total HT", ">100,00", ">TVA<", ">5,00", "Total TTC", ">105,00"]);
  assert.doesNotMatch(html, /20,00%/);
});

test("a reservation that recorded no mode is read from its amounts", () => {
  const html = render(
    {
      ...reservation,
      subtotalAmount: "140",
      subtotalExclTax: "135",
      taxAmount: "27",
      taxDisplayMode: null,
    },
    162,
  );
  assert.match(html, /Total HT/);
  assert.doesNotMatch(html, /Sous-total TTC/);
});

test("prices with tax: the subtotal tax included has a line of its own", () => {
  const html = render(reservation);
  assert.match(html, /Sous-total TTC/);
});

test("a discount typed by hand is a « Remise »; « Réduction promo » stays a promo code's", () => {
  assert.match(render({ ...reservation, promoCodeSnapshot: null }), /Remise/);
  assert.doesNotMatch(render({ ...reservation, promoCodeSnapshot: null }), /Réduction promo/);
  assert.match(render(reservation), /Réduction promo/);
});

test("a line billed longer than the rental says so", () => {
  const html = render({
    ...reservation,
    items: [
      {
        ...reservation.items![0]!,
        // 9 hours billed as one day.
        pricingBreakdown: { duration: 1, pricingMode: "day" },
      },
    ],
  });
  assert.match(html, /9 heures facturés 1 jour/);
});

test("a helmet booked without a size shows its size to be chosen, not a size", () => {
  const html = render({
    ...reservation,
    items: [
      {
        id: "helmet",
        productId: "helmet",
        quantity: 1,
        unitPrice: "10",
        totalPrice: "10",
        combinationKey: null,
        selectedAttributes: null,
        product: {
          name: "Casque",
          trackUnits: true,
          bookingAttributeAxes: [{ key: "taille", label: "Taille", position: 0 }],
        },
        productSnapshot: { name: "Casque", selectedAttributes: null },
      },
    ],
  });
  assert.match(html, /Taille: à définir/);
});

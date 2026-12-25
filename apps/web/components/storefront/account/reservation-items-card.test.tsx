import assert from "node:assert/strict";
import { test } from "node:test";
import React, { type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import fr from "@/messages/fr.json";
import { ReservationItemsCard } from "./reservation-items-card";

// tsx compiles @louez/ui (outside this app's tsconfig) with the classic JSX
// runtime, so its JSX components need React in scope.
(globalThis as { React?: typeof React }).React = React;

// The customer's own reservation page: the total is explained by the rows
// above it, the delivery fee and the discount included, and the deposit is
// apart from it.

const render = (props: Partial<ComponentProps<typeof ReservationItemsCard>>) =>
  renderToStaticMarkup(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="fr" timeZone="Europe/Paris" messages={fr}>
        <ReservationItemsCard
          items={[
            {
              id: "line-1",
              name: "Kayak de mer",
              imageUrl: null,
              quantity: 2,
              unitPrice: 195,
              totalPrice: 390,
              insured: false,
            },
          ]}
          totals={{ subtotalAmount: 390, totalAmount: 390 }}
          deposit={0}
          depositLabel={null}
          damageFees={0}
          amountPaid={0}
          remainingDue={0}
          isUnsettled
          notes={null}
          currency="EUR"
          {...props}
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  ).replace(/\s|&nbsp;/g, " ");

/** Each text appears after the one before it. */
const assertInOrder = (html: string, texts: string[]) => {
  let position = -1;
  for (const text of texts) {
    const next = html.indexOf(text, position + 1);
    assert.ok(next > position, `${text} comes after the text before it (${texts.join(" → ")})`);
    position = next;
  }
};

test("the delivery fee and the discount explain the total, the deposit comes apart", () => {
  const html = render({
    totals: { subtotalAmount: 390, discountAmount: 10, deliveryFee: 154.24, totalAmount: 534.24 },
    deposit: 500,
    depositLabel: "Bloquée",
  });
  assertInOrder(html, [
    "Sous-total location",
    ">390,00",
    "Remise",
    ">-10,00",
    "Frais de livraison",
    ">154,24",
    ">Total<",
    ">534,24",
    "Caution",
    "Bloquée",
    ">500,00",
  ]);
});

test("a delivery offered by the store reads as free, never as changed", () => {
  const html = render({
    totals: { subtotalAmount: 390, deliveryFee: 0, isDelivered: true, totalAmount: 390 },
  });
  assertInOrder(html, ["Sous-total location", "Frais de livraison", ">Gratuit<", ">Total<"]);
  assert.doesNotMatch(html, /[Mm]odifi/);
  assert.doesNotMatch(html, />0,00/);
});

test("prices before tax add the tax after the total before tax", () => {
  const html = render({
    totals: {
      subtotalAmount: 390,
      deliveryFee: 144.24,
      totalAmount: 641.09,
      subtotalExclTax: 534.24,
      taxAmount: 106.85,
      taxRate: 20,
      taxDisplayMode: "exclusive",
    },
  });
  assertInOrder(html, [
    "Sous-total HT",
    ">390,00",
    "Frais de livraison",
    ">144,24",
    "Total HT",
    ">534,24",
    "TVA (20%)",
    ">106,85",
    ">Total<",
    ">641,09",
  ]);
});

test("prices with tax show the tax the total includes beneath it", () => {
  const html = render({
    totals: {
      subtotalAmount: 390,
      deliveryFee: 154.24,
      totalAmount: 544.24,
      subtotalExclTax: 453.53,
      taxAmount: 90.71,
      taxRate: 20,
      taxDisplayMode: "inclusive",
    },
  });
  assertInOrder(html, [
    "Sous-total location",
    "Frais de livraison",
    ">154,24",
    ">Total<",
    ">544,24",
    "dont HT",
    ">453,53",
    "dont TVA (20%)",
    ">90,71",
  ]);
});

test("no rate named when the tax is not the reservation's rate", () => {
  // The store's rate is 20 %, the product is taxed at 5 %, tax included.
  const html = render({
    totals: {
      subtotalAmount: 105,
      deliveryFee: 10,
      totalAmount: 115,
      subtotalExclTax: 109.52,
      taxAmount: 5.48,
      taxRate: 20,
      taxDisplayMode: "inclusive",
    },
  });
  assertInOrder(html, [">Total<", ">115,00", "dont HT", ">109,52", ">dont TVA<", ">5,48"]);
  assert.doesNotMatch(html, /20%/);
});

test("without a delivery fee nor a discount, the total alone", () => {
  const html = render({});
  assert.match(html, />Total</);
  assert.doesNotMatch(html, /Sous-total|Remise|Frais de livraison|Caution/);
});

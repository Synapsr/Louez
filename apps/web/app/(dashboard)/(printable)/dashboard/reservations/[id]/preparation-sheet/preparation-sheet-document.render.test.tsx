import assert from "node:assert/strict";
import test from "node:test";

import { NextIntlClientProvider } from "next-intl";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { PreparationSheetOutput } from "@louez/api/contracts/reservation-preparation-sheet";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/fr.json";

import { PreparationSheetDocument } from "./preparation-sheet-document";

// tsx loads the shared UI package through CommonJS with the classic JSX runtime.
Object.assign(globalThis, { React });

const render = (sheet: PreparationSheetOutput, timeZone = "Europe/Paris") =>
  renderToStaticMarkup(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.io",
        NEXT_PUBLIC_APP_DOMAIN: "louez.io",
      })}
    >
      <NextIntlClientProvider locale="fr" timeZone={timeZone} messages={messages}>
        <PreparationSheetDocument sheet={sheet} />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  )
    .replace(/\s|&nbsp;/g, " ")
    .replace(/&#x27;/g, "'");

const field = { format: null, unit: null } as const;

const sheet: PreparationSheetOutput = {
  reservation: {
    id: "res_1",
    number: "2030-0042",
    status: "confirmed",
    startDate: new Date("2030-06-01T07:30:00Z"),
    endDate: new Date("2030-06-03T16:00:00Z"),
    links: { dashboard: "https://app.louez.io/dashboard/reservations/res_1?store=s1" },
  },
  store: { name: "Harbour Rentals", timezone: "Europe/Paris" },
  customer: {
    id: "cus_1",
    customerType: "individual",
    firstName: "Ada",
    lastName: "Lovelace",
    companyName: null,
    email: "ada@example.com",
    phone: "+33600000000",
    links: { dashboard: "https://app.louez.io/dashboard/customers/cus_1?store=s1" },
  },
  customerFields: [{ id: "shoe", label: "Pointure", type: "text", ...field, value: "42" }],
  outbound: {
    method: "store",
    location: {
      name: "Kiosque du port",
      address: "1 Quai",
      city: "Brest",
      postalCode: "29200",
      country: "FR",
    },
    address: null,
  },
  return: {
    method: "address",
    location: null,
    address: { address: "2 rue du Port", city: "Brest", postalCode: "29200", country: "FR" },
  },
  lines: [
    {
      id: "line_bike",
      productId: "bike",
      name: "Vélo",
      isCustomItem: false,
      options: [
        { key: "size", label: "Taille", value: "M" },
        { key: "color", label: "Couleur", value: null },
      ],
      quantity: 2,
      units: {
        assigned: [{ id: "riu_1", productUnitId: "unit_1", identifier: "SN-001" }],
        deleted: [{ id: "riu_2", identifier: "SN-002" }],
        missing: 1,
      },
      accessories: [
        { productId: "helmet", name: "Casque", required: true, quantityPerUnit: 1, booked: 1 },
        { productId: "basket", name: "Panier", required: false, quantityPerUnit: 1, booked: 2 },
      ],
      details: [
        {
          unitIndex: 0,
          participantName: "Léa",
          fields: [
            {
              id: "height",
              label: "Taille",
              type: "number",
              format: null,
              unit: "cm",
              value: "172",
            },
            { id: "helmetSize", label: "Casque fourni", type: "checkbox", ...field, value: "true" },
            { id: "course", label: "Stage", type: "date", ...field, value: "2030-06-01" },
          ],
          incomplete: false,
        },
        {
          unitIndex: 1,
          participantName: null,
          fields: [
            {
              id: "height",
              label: "Taille",
              type: "number",
              format: null,
              unit: "cm",
              value: null,
            },
          ],
          incomplete: true,
        },
      ],
    },
    {
      id: "line_trailer",
      productId: null,
      name: "Remorque",
      isCustomItem: true,
      options: [],
      quantity: 1,
      units: null,
      accessories: [],
      details: [],
    },
  ],
  missingAccessories: [
    {
      accessoryId: "helmet",
      accessoryName: "Casque",
      products: [
        { productId: "bike", productName: "Vélo" },
        { productId: "kayak", productName: "Kayak" },
      ],
      required: 3,
      booked: 1,
    },
  ],
  notes: { internal: "Vérifier les freins", customer: "J'arrive en train" },
  links: {
    dashboard: "https://app.louez.io/dashboard/reservations/res_1/preparation-sheet?store=s1",
  },
};

/** Each text appears after the one before it, from the first one on. */
const assertInOrder = (html: string, texts: string[]) => {
  let position = -1;
  for (const text of texts) {
    const next = html.indexOf(text, position + 1);
    assert.ok(next > position, `${text} comes after the text before it (${texts.join(" → ")})`);
    position = next;
  }
};

test("the sheet reads top to bottom as the team prepares: when and who in one strip, the list to tick, the notes, the signatures", () => {
  const html = render(sheet);
  assertInOrder(html, [
    "Retour à la réservation",
    "Imprimer",
    "Harbour Rentals",
    "Fiche de préparation",
    "Réservation #2030-0042",
    "Confirmée",
    "Départ",
    "samedi 1 juin 2030",
    "09:30",
    "En boutique",
    "Kiosque du port · 1 Quai, 29200 Brest, FR",
    "Retour",
    "18:00",
    "Récupéré chez le client",
    "2 rue du Port, 29200 Brest, FR",
    "Ada Lovelace",
    "+33600000000",
    "ada@example.com",
    "Pointure",
    "42",
    "Accessoires obligatoires manquants",
    "Casque pour Vélo et Kayak : 1 réservé sur 3 requis",
    "Articles à préparer",
    "Unités",
    "Qté",
    "Vélo",
    "Taille: M · Couleur: à définir",
    "Casque",
    "obligatoire, 1 par unité, 1 réservé",
    "Panier",
    "2 réservés",
    "SN-001",
    "SN-002 (supprimée du stock)",
    "1 unité à attribuer",
    "× 2",
    "Unité 1/2 · Léa",
    "172 cm",
    "Oui",
    "Stage",
    "1 juin 2030",
    "Unité 2/2",
    "à compléter",
    "Remorque",
    "Notes de l'équipe",
    "Vérifier les freins",
    "Note du client",
    "J'arrive en train",
    "Préparé par",
    "Retour vérifié par",
  ]);
});

test("the screen's controls stay off paper, and the sheet stays light whatever the theme", () => {
  const html = render(sheet);
  assert.match(html, /class="[^"]*print:hidden[^"]*"/);
  assert.match(html, /<article class="light /);
  assert.match(html, /href="\/dashboard\/reservations\/res_1"/);
});

test("without the customer, their warnings or notes, the sheet keeps only what is there", () => {
  const html = render({
    ...sheet,
    customer: null,
    customerFields: [],
    missingAccessories: [],
    notes: { internal: null, customer: "  " },
  });
  for (const text of ["Ada Lovelace", "Accessoires obligatoires manquants", "Notes de l'équipe"]) {
    assert.ok(!html.includes(text), `${text} is left out`);
  }
  assert.ok(html.includes("Articles à préparer"));
});

test("a date field is its calendar day, whatever the time zone it is read in", () => {
  for (const timeZone of ["Pacific/Honolulu", "Europe/Paris", "Pacific/Kiritimati"]) {
    assert.match(render(sheet, timeZone), /Stage<\/dt><dd[^>]*>1 juin 2030</, timeZone);
  }
});

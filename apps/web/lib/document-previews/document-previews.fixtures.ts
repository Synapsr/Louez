import { locales, localeNames } from "@/i18n/config";

import type { DocumentPreviewStore } from "./document-previews.types";

export const DOCUMENT_PREVIEW_STORES: readonly DocumentPreviewStore[] = [
  {
    id: "with-logo",
    label: "Avec logo",
    name: "Ar Mor Location",
    slug: "ar-mor-location",
    logoUrl: "https://placehold.co/240x60/0e7490/ffffff/png?text=Ar+Mor+Location&font=raleway",
    primaryColor: "#0e7490",
    email: "contact@armor.example",
    phone: "+33 2 98 00 00 00",
    address: "2 quai du Port, 29900 Concarneau",
    timezone: "Europe/Paris",
    country: "FR",
    currency: "EUR",
  },
  {
    // No logo, so the wordmark fallback kicks in, with a deliberately loud
    // primary color: if a document looks right under both stores it looks right.
    id: "wordmark-loud",
    label: "Wordmark, couleur vive",
    name: "Vélo Ribine",
    slug: "velo-ribine",
    logoUrl: null,
    primaryColor: "#16a34a",
    email: "salut@veloribine.example",
    phone: "+33 6 12 34 56 78",
    address: "14 rue de Siam, 29200 Brest",
    timezone: "Europe/Paris",
    country: "FR",
    currency: "EUR",
  },
];

export const DEFAULT_DOCUMENT_PREVIEW_STORE_ID = DOCUMENT_PREVIEW_STORES[0].id;

export const EMAIL_PREVIEW_LOCALES = locales;

export const PDF_PREVIEW_LOCALES = locales;
export type PdfPreviewLocale = (typeof PDF_PREVIEW_LOCALES)[number];

export const DOCUMENT_PREVIEW_LOCALE_LABELS = localeNames;

export const PREVIEW_LINK_URL = "https://example.com/preview-link";

/** How the store is paid outside online payment, as it writes it in its payment settings. */
export const PREVIEW_PAYMENT_INSTRUCTIONS = {
  text: "Virement : Ar Mor Location\nIBAN FR76 3000 4000 0312 3456 7890 143\nOu en espèces ou par carte au retrait",
  link: "https://www.paypal.com/paypalme/armorlocation",
};

/** The store's own words, as a store writes them in its notification settings or by hand. */
export const PREVIEW_STORE_NOTE =
  "Pensez à prendre une pièce d'identité : on la vérifie au départ. Les casques et l'antivol sont fournis.";

export const previewCustomer = {
  firstName: "Tanguy",
  lastName: "Le Goff",
  email: "tanguy.legoff@example.com",
  phone: "+33 6 98 76 54 32",
  address: "5 rue des Goélands",
  city: "Quimper",
  postalCode: "29000",
};

/** The demo store's product photos (scripts/seed/demo), public on the dev bucket. */
const DEMO_PRODUCT_IMAGES = "https://louez-dev.s3.fr-par.scw.cloud/demo/ar-mor-location/products";

export const previewReservation = {
  number: "2026-0365",
  createdAt: new Date("2026-07-28T14:20:00.000Z"),
  startDate: new Date("2026-08-06T07:00:00.000Z"),
  endDate: new Date("2026-08-09T16:00:00.000Z"),
  previousStartDate: new Date("2026-08-05T07:00:00.000Z"),
  previousEndDate: new Date("2026-08-08T16:00:00.000Z"),
  items: [
    {
      name: "Paddle géant",
      quantity: 2,
      unitPrice: 229,
      totalPrice: 458,
      imageUrl: `${DEMO_PRODUCT_IMAGES}/sup.png`,
    },
    {
      name: "Combinaison enfant",
      quantity: 1,
      unitPrice: 700,
      totalPrice: 700,
      imageUrl: `${DEMO_PRODUCT_IMAGES}/wetsuit.jpg`,
    },
  ],
  subtotal: 1158,
  deposit: 100,
  deliveryFee: 25,
  // The rental's total: the lines plus the delivery fee. The deposit is never in it.
  total: 1183,
  // Prices given tax included; the split covers the whole total, delivery included.
  taxRate: 20,
  subtotalExclTax: 985.83,
  taxAmount: 197.17,
  taxDisplayMode: "inclusive" as const,
  // Delivered to a beach, brought back to the store's second location: both
  // cases the reminders name a place for.
  delivery: {
    outboundMethod: "address",
    returnMethod: "store",
    deliveryAddress: "Plage de Kerleven",
    deliveryCity: "La Forêt-Fouesnant",
    deliveryPostalCode: "29940",
    returnLocationSnapshot: {
      type: "additional" as const,
      name: "Ar Mor Location Port-la-Forêt",
      address: "Quai Jacques Kerhoas",
      city: "La Forêt-Fouesnant",
      postalCode: "29940",
      country: "FR",
    },
  },
};

/** Rich-text CGV as a store would paste them, to exercise the contract's HTML parser. */
export const previewCgvHtml = `
<h2>Article 1 — Objet</h2>
<p>Les présentes conditions générales régissent la location de matériel nautique proposée par le loueur au client.</p>
<h2>Article 2 — Caution</h2>
<p>Une caution est demandée à la remise du matériel. Elle est restituée au retour, déduction faite des éventuels dommages constatés.</p>
<ul>
  <li>Le matériel est vérifié en présence du client au départ et au retour.</li>
  <li>Toute casse ou perte est facturée au prix de remplacement.</li>
</ul>
<h2>Article 3 — Annulation</h2>
<p>Toute annulation intervenant moins de 48 heures avant le début de la location reste due dans son intégralité, <strong>sauf conditions météo</strong> rendant la pratique dangereuse.</p>
`;

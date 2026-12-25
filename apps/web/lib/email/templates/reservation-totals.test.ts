import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { render } from "@react-email/render";

import { supportedLocales, type ReservationLocationSnapshot } from "@louez/types";

import { getEmailTranslations, type EmailLocale } from "../i18n";
import { QuoteSentEmail } from "./quote-sent";
import { RequestAcceptedEmail } from "./request-accepted";
import { ReservationConfirmationEmail } from "./reservation-confirmation";

// The three e-mails that state a reservation's amounts and places: the quote,
// the accepted request and the confirmation. Their totals add up from top to
// bottom in every tax mode, and the place they name is where the equipment
// actually goes: the customer's address when delivered, never the store's.

const base = {
  storeName: "Kayaks du Port",
  storeAddress: "1 quai du Port, 29200 Brest",
  storeCountry: "FR",
  storeTimezone: "Europe/Paris",
  customerFirstName: "Ada",
  reservationNumber: "2030-0042",
  startDate: new Date("2030-06-01T09:00:00Z"),
  endDate: new Date("2030-06-03T17:00:00Z"),
  items: [
    { name: "Sea kayak", quantity: 2, unitPrice: 150, totalPrice: 300 },
    { name: "Paddle", quantity: 1, unitPrice: 90, totalPrice: 90 },
  ],
  reservationUrl: "https://kayaks.example.test/account/reservations/1",
};

// 390.00 of lines, 10.00 off, 154.24 of delivery: 534.24 to pay, the deposit apart.
const delivered = {
  subtotal: 390,
  discountAmount: 10,
  deliveryFee: 154.24,
  deposit: 500,
  outboundMethod: "address",
  returnMethod: "store",
  deliveryAddress: "5 rue des Goélands",
  deliveryCity: "Quimper",
  deliveryPostalCode: "29000",
};
const inclusive = {
  ...delivered,
  total: 534.24,
  taxRate: 20,
  subtotalExclTax: 445.2,
  taxAmount: 89.04,
  taxDisplayMode: "inclusive" as const,
};
const exclusive = {
  ...delivered,
  total: 641.09,
  taxRate: 20,
  subtotalExclTax: 534.24,
  taxAmount: 106.85,
  taxDisplayMode: "exclusive" as const,
};

type Details = typeof inclusive | typeof exclusive | Record<string, unknown>;

const TEMPLATES = {
  quote: (details: Details, locale: EmailLocale) =>
    QuoteSentEmail({ ...base, subtotal: 0, total: 0, ...details, locale }),
  accepted: (details: Details, locale: EmailLocale) =>
    RequestAcceptedEmail({
      ...base,
      subtotal: 0,
      total: 0,
      ...details,
      contractUrl: "https://kayaks.example.test/contract",
      locale,
    }),
  confirmation: (details: Details, locale: EmailLocale) =>
    ReservationConfirmationEmail({ ...base, subtotal: 0, total: 0, ...details, locale }),
};

/** As React writes text into the HTML. */
const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");

const htmlOf = async (element: Parameters<typeof render>[0]) =>
  (await render(element)).replace(/<!-- -->/g, "");

/** Where each label first appears; -1 when it does not. */
const positions = (html: string, labels: string[]) =>
  labels.map((label) => html.indexOf(`>${escapeHtml(label)}<`));

const assertInOrder = (html: string, labels: string[], message: string) => {
  const found = positions(html, labels);
  labels.forEach((label, index) => assert.ok(found[index] >= 0, `${message}: "${label}" missing`));
  assert.deepEqual(
    [...found].sort((a, b) => a - b),
    found,
    `${message}: ${labels.join(" → ")}`,
  );
};

describe("reservation e-mail totals", () => {
  for (const [name, template] of Object.entries(TEMPLATES)) {
    test(`${name}: prices with tax, delivered, in every language`, async () => {
      for (const locale of supportedLocales) {
        const tc = getEmailTranslations(locale).common;
        const html = await htmlOf(template(inclusive, locale));
        assertInOrder(
          html,
          [
            tc.subtotalInclTax,
            tc.discount,
            tc.deliveryFee,
            tc.totalToPay,
            tc.includedExclTax,
            tc.includedTax.replace("{rate}", "20"),
            tc.deposit,
          ],
          `${name}/${locale}`,
        );
        assert.ok(
          !html.includes(`>${escapeHtml(tc.subtotalExclTax)}<`),
          `${name}/${locale}: no HT subtotal`,
        );
        assert.ok(
          html.includes(escapeHtml(tc.deliveryAddress)),
          `${name}/${locale}: delivery label`,
        );
        assert.ok(html.includes("5 rue des Goélands, 29000 Quimper"), `${name}/${locale}: address`);
        assert.doesNotMatch(html, /\{(rate|number|name|storeName|timezone)\}/, `${name}/${locale}`);
      }
    });

    test(`${name}: prices before tax add up to the total before tax, then the tax`, async () => {
      const tc = getEmailTranslations("fr").common;
      const html = await htmlOf(template(exclusive, "fr"));
      assertInOrder(
        html,
        [
          tc.subtotalExclTax,
          tc.discount,
          tc.deliveryFee,
          tc.totalExclTax,
          tc.taxAmount.replace("{rate}", "20"),
          tc.totalToPay,
          tc.deposit,
        ],
        name,
      );
      for (const amount of ["390,00", "-10,00", "154,24", "534,24", "106,85", "641,09", "500,00"]) {
        assert.ok(html.includes(amount), `${name}: ${amount}`);
      }
      assert.ok(!html.includes(`>${tc.includedExclTax}<`), `${name}: no "of which" rows`);
    });

    test(`${name}: no tax, a discount and no delivery`, async () => {
      const tc = getEmailTranslations("en").common;
      const html = await htmlOf(
        template({ subtotal: 390, discountAmount: 40, total: 350, deposit: 0 }, "en"),
      );
      assertInOrder(html, [tc.subtotal, tc.discount, tc.totalToPay], name);
      assert.ok(html.includes("-€40.00"), `${name}: the discount is subtracted`);
      assert.ok(!html.includes(`>${tc.deliveryFee}<`), `${name}: no delivery fee row`);
      assert.ok(!html.includes(`>${tc.deposit}<`), `${name}: no deposit row`);
      assert.ok(!html.includes(tc.deliveryAddress), `${name}: no delivery address`);
    });

    test(`${name}: a delivery offered reads as free, in every language`, async () => {
      for (const locale of supportedLocales) {
        const tc = getEmailTranslations(locale).common;
        const html = await htmlOf(
          template({ subtotal: 390, total: 390, deliveryFee: 0, returnMethod: "address" }, locale),
        );
        assertInOrder(
          html,
          [tc.subtotal, tc.deliveryFee, tc.free, tc.totalToPay],
          `${name}/${locale}`,
        );
      }
    });

    test(`${name}: nothing to add, the items and the total to pay`, async () => {
      const tc = getEmailTranslations("en").common;
      const html = await htmlOf(template({ subtotal: 390, total: 390 }, "en"));
      assert.ok(html.includes(`>${tc.totalToPay}<`));
      assert.ok(!html.includes(`>${tc.subtotal}<`), `${name}: no subtotal repeating the total`);
    });

    test(`${name}: a store pickup names the store and its address`, async () => {
      const tc = getEmailTranslations("en").common;
      const html = await htmlOf(template({ subtotal: 390, total: 390 }, "en"));
      assert.ok(html.includes(`>${tc.pickupAddress}<`), `${name}: pickup label`);
      assert.match(html, /Kayaks du Port<br\/?>1 quai du Port, 29200 Brest/);
      assert.ok(!html.includes(tc.deliveryAddress), `${name}: no delivery label`);
    });

    test(`${name}: a location booked for both legs names it once`, async () => {
      const tc = getEmailTranslations("en").common;
      const port: ReservationLocationSnapshot = {
        type: "additional",
        name: "Harbour desk",
        address: "3 Dock Road",
        city: "Brest",
        postalCode: "29200",
        country: "FR",
      };
      const html = await htmlOf(
        template(
          { subtotal: 390, total: 390, pickupLocationSnapshot: port, returnLocationSnapshot: port },
          "en",
        ),
      );
      assert.ok(html.includes(`>${tc.pickupAndReturnAddress}<`), `${name}: one row`);
      assert.match(html, /Harbour desk<br\/?>3 Dock Road, 29200 Brest/);
      assert.ok(!html.includes(`>${tc.returnAddress}<`), `${name}: no second row`);
    });

    test(`${name}: delivered and collected at the customer's: one row, no store name`, async () => {
      const tc = getEmailTranslations("en").common;
      const html = await htmlOf(template({ ...inclusive, returnMethod: "address" }, "en"));
      assert.ok(html.includes(`>${tc.deliveryAndCollectionAddress}<`), name);
      assert.ok(!html.includes(`>${tc.pickupAddress}<`), `${name}: no store pickup`);
      assert.doesNotMatch(html, /Kayaks du Port<br\/?>5 rue des Goélands/);
    });

    test(`${name}: a message that never recorded its places names none, not the store's`, async () => {
      const tc = getEmailTranslations("en").common;
      const html = await htmlOf(
        template({ subtotal: 390, total: 390, placesRecorded: false }, "en"),
      );
      for (const label of [tc.pickupAddress, tc.pickupAndReturnAddress, tc.deliveryAddress]) {
        assert.ok(!html.includes(`>${label}<`), `${name}: no "${label}"`);
      }
      // The footer names the store with its address; the place block does not.
      assert.equal(
        html.split("1 quai du Port").length - 1,
        1,
        `${name}: no store address as the place`,
      );
    });

    test(`${name}: a location recorded without an address is named alone`, async () => {
      const tc = getEmailTranslations("en").common;
      const desk: ReservationLocationSnapshot = {
        type: "additional",
        name: "Harbour desk",
        address: "",
        city: "",
        postalCode: "",
        country: "FR",
      };
      const html = await htmlOf(
        template(
          { subtotal: 390, total: 390, pickupLocationSnapshot: desk, returnLocationSnapshot: desk },
          "en",
        ),
      );
      assert.ok(html.includes(`>${tc.pickupAndReturnAddress}<`), name);
      assert.match(html, />Harbour desk</);
      assert.doesNotMatch(html, /Harbour desk<br/);
    });

    test(`${name}: no rate named when a product's own rate makes the tax another one`, async () => {
      const tc = getEmailTranslations("fr").common;
      // The store's rate is 20 %, the product is taxed at 5 %: 100.00 + 5.00.
      const exclusiveHtml = await htmlOf(
        template(
          {
            subtotal: 100,
            total: 105,
            subtotalExclTax: 100,
            taxAmount: 5,
            taxRate: 20,
            taxDisplayMode: "exclusive",
          },
          "fr",
        ),
      );
      assert.ok(
        exclusiveHtml.includes(`>${tc.taxAmountNoRate}<`),
        `${name}: "${tc.taxAmountNoRate}"`,
      );
      assert.ok(!exclusiveHtml.includes("(20%)"), `${name}: no 20 %`);

      const inclusiveHtml = await htmlOf(
        template(
          {
            subtotal: 105,
            total: 105,
            subtotalExclTax: 100,
            taxAmount: 5,
            taxRate: 20,
            taxDisplayMode: "inclusive",
          },
          "fr",
        ),
      );
      assert.ok(
        inclusiveHtml.includes(`>${tc.includedTaxNoRate}<`),
        `${name}: "${tc.includedTaxNoRate}"`,
      );
      assert.ok(!inclusiveHtml.includes("(20%)"), `${name}: no 20 %`);
    });

    test(`${name}: a discount the engine capped shows the total alone`, async () => {
      const tc = getEmailTranslations("en").common;
      const html = await htmlOf(template({ subtotal: 120, discountAmount: 110, total: 20 }, "en"));
      assert.ok(html.includes(`>${tc.totalToPay}<`), name);
      assert.ok(html.includes("€20.00"), name);
      for (const label of [tc.subtotal, tc.discount]) {
        assert.ok(!html.includes(`>${label}<`), `${name}: no "${label}"`);
      }
    });
  }
});

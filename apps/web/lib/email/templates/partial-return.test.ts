import assert from "node:assert/strict";
import { test } from "node:test";
import { render } from "@react-email/render";

import { supportedLocales } from "@louez/types";

import { getEmailTranslations } from "../i18n";
import { PartialReturnEmail, getPartialReturnEmailSubject } from "./partial-return";

const props = {
  storeName: "Kayaks",
  storeEmail: "store@example.test",
  storePhone: "+33 6 00 00 00 00",
  storeCountry: "FR",
  storeTimezone: "Europe/Paris",
  customerFirstName: "Ada",
  reservationNumber: "2030-0001",
  returnedAt: new Date("2030-06-02T08:30:00Z"),
  returned: [
    { name: "Folding chair", quantity: 3, units: ["CH-01", "CH-02"] },
    { name: "Parasol", quantity: 1, units: [] },
  ],
  stillOut: [{ name: "Folding chair", quantity: 2 }],
  endDate: new Date("2030-06-03T17:00:00Z"),
  depositHeld: true,
};

/** A text as the rendered HTML holds it: React escapes quotes and ampersands. */
const asHtml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("'", "&#x27;").replaceAll('"', "&quot;");

test("the receipt renders in every customer language, with its subject", async () => {
  for (const locale of supportedLocales) {
    const messages = getEmailTranslations(locale).partialReturn;
    const html = await render(PartialReturnEmail({ ...props, locale }));
    assert.ok(html.includes(asHtml(messages.title)), `${locale}: the title`);
    assert.ok(html.includes(asHtml(messages.returnedNowLabel)), `${locale}: what came back`);
    assert.ok(html.includes(asHtml(messages.stillOutLabel)), `${locale}: what is still out`);
    assert.ok(html.includes(asHtml(messages.priceUnchanged)), `${locale}: the price unchanged`);
    assert.ok(html.includes(asHtml(messages.depositHeld)), `${locale}: the deposit held`);
    assert.match(html, /CH-01, CH-02/, `${locale}: the units by identifier`);
    assert.match(html, /store@example\.test/, `${locale}: the store's email`);
    assert.ok(!/\{(number|name|storeName|timezone)\}/.test(html), `${locale}: no placeholder left`);
    const subject = getPartialReturnEmailSubject(locale, "2030-0001", "Kayaks");
    assert.match(subject, /2030-0001/, `${locale}: the subject names the reservation`);
    assert.match(subject, /Kayaks/, `${locale}: the subject names the store`);
    assert.ok(!/\{(number|storeName)\}/.test(subject), `${locale}: no placeholder in the subject`);
  }
});

test("the receipt says what came back, what is still out and until when, in the store's time", async () => {
  const html = await render(PartialReturnEmail({ ...props, locale: "en" }));
  assert.match(html, /Return recorded/);
  assert.match(html, /Folding chair(<!-- -->)? × 3(<!-- -->)? \(CH-01, CH-02\)/);
  assert.match(html, /Parasol/);
  assert.match(html, /Folding chair(<!-- -->)? × 2/);
  // Paris time: 10:30 on the return, 19:00 on the due date.
  assert.match(html, /Sunday, June 2, 2030 at 10:30 AM/);
  assert.match(html, /Monday, June 3, 2030 at 7:00 PM/);
  assert.match(html, /Your rental amount does not change\./);
  assert.match(html, /Your security deposit remains held until all equipment is returned\./);
  assert.equal(
    getPartialReturnEmailSubject("en", "2030-0001", "Kayaks"),
    "Return recorded: reservation #2030-0001 — Kayaks",
  );
  assert.equal(
    getPartialReturnEmailSubject("fr", "2030-0001", "Kayaks"),
    "Retour enregistré : réservation #2030-0001 — Kayaks",
  );

  const fr = await render(PartialReturnEmail({ ...props, locale: "fr" }));
  assert.match(fr, /Le montant de votre location ne change pas\./);
  assert.match(fr, /Votre caution reste en place jusqu(&#x27;|')au retour de tout le matériel\./);
});

test("no deposit, no word of one; nothing left out, said so", async () => {
  const html = await render(
    PartialReturnEmail({ ...props, depositHeld: false, stillOut: [], locale: "en" }),
  );
  assert.doesNotMatch(html, /security deposit/);
  assert.match(html, /All the equipment has now been returned\./);
  assert.doesNotMatch(html, /Still out on rental/);
});

test("the store's own subject, greeting and message replace the defaults", async () => {
  const html = await render(
    PartialReturnEmail({
      ...props,
      locale: "en",
      customContent: {
        subject: "Thanks for #{number}",
        greeting: "Dear {name},",
        message: "See you soon for #{number}.",
      },
    }),
  );
  assert.match(html, /Thanks for #2030-0001/);
  assert.match(html, /Dear Ada,/);
  assert.match(html, /See you soon for #2030-0001\./);
});

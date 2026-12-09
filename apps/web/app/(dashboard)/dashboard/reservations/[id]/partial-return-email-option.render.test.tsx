// The shared UI package loads with the classic JSX runtime: the DOM setup gives it React.
import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { test } from "node:test";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import messages from "@/messages/fr.json";

import { PartialReturnEmailOption } from "./partial-return-email-option";
import {
  partialReturnEmailOption,
  type PartialReturnEmailOption as Option,
} from "./util.partial-returns";

// "Prévenir le client par e-mail": ticked by default when the store sends the
// receipt and the customer has an address, greyed out with why otherwise.

const render = (option: Option, checked: boolean) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="fr" timeZone="Europe/Paris" messages={messages}>
      <PartialReturnEmailOption option={option} checked={checked} onCheckedChange={() => {}} />
    </NextIntlClientProvider>,
  );

/** The checkbox's attributes, its classes left out: they name the states too. */
const checkbox = (html: string) => {
  const match = /<(?:button|span)[^>]*data-slot="checkbox"[^>]*>/.exec(html);
  assert.ok(match, "the checkbox renders");
  return match[0].replace(/ class="[^"]*"/, "");
};

test("checked by default when the store sends the receipt and the customer has an address", () => {
  const option = partialReturnEmailOption({ emailEnabled: true, customerEmail: "ada@example.com" });
  const html = render(option, true);
  assert.match(html, /Prévenir le client par e-mail/);
  assert.match(checkbox(html), /data-checked/);
  assert.doesNotMatch(checkbox(html), /data-disabled/);
  assert.match(html, /Il reçoit ce qui est revenu/);
});

test("unticked per action when the customer at the counter wants no email", () => {
  const html = render("available", false);
  assert.match(checkbox(html), /data-unchecked/);
  assert.doesNotMatch(checkbox(html), /data-disabled/);
});

test("greyed out, with a link to the settings, when the store turned the email off", () => {
  const option = partialReturnEmailOption({
    emailEnabled: false,
    customerEmail: "ada@example.com",
  });
  const html = render(option, true);
  assert.match(checkbox(html), /data-disabled/);
  assert.match(checkbox(html), /data-unchecked/);
  assert.match(html, /Cet e-mail est désactivé dans vos réglages\./);
  assert.match(html, /href="\/dashboard\/settings\/notifications"/);
});

test("greyed out when the customer has no email address", () => {
  const option = partialReturnEmailOption({ emailEnabled: true, customerEmail: null });
  const html = render(option, true);
  assert.match(checkbox(html), /data-disabled/);
  assert.match(checkbox(html), /data-unchecked/);
  assert.match(html, /Le client n&#x27;a pas d&#x27;adresse e-mail\./);
});

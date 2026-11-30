import assert from "node:assert/strict";
import { test } from "node:test";
import { render } from "@react-email/render";

import { supportedLocales } from "@louez/types";

import { getEmailTranslations } from "../i18n";
import { StripeAccountMigratedEmail } from "./stripe-account-migrated";

// The owner's e-mail once the store moved to a Stripe account of its own: the news, the
// delay Stripe puts on a new account's first payout, and, while Stripe has not enabled
// its payouts, the bank account it still checks; a link to the payment settings.

const props = {
  storeName: "Kayaks",
  ctaUrl: "https://app.example.test/dashboard/settings/payments?store=store_1",
};

/** The text as an e-mail client shows it: apostrophes are escaped in the HTML. */
const textOf = (html: string) => html.replace(/&#x27;|&#39;/g, "'");

test("the switch renders in every owner language, the payouts line only while Stripe checks the bank", async () => {
  for (const locale of supportedLocales) {
    const messages = getEmailTranslations(locale).stripeAccountMigrated;
    const pending = textOf(
      await render(StripeAccountMigratedEmail({ ...props, payoutsEnabled: false, locale })),
    );
    assert.ok(pending.includes(messages.title), `${locale}: the news`);
    assert.ok(pending.includes(messages.firstPayout), `${locale}: the first payout's delay`);
    assert.ok(pending.includes(messages.payoutsPending), `${locale}: the bank still checked`);
    assert.ok(pending.includes(messages.cta), `${locale}: the link's words`);
    assert.ok(pending.includes(props.ctaUrl), `${locale}: the payment settings`);
    assert.ok(!/\{storeName\}/.test(pending), `${locale}: no placeholder left`);

    const enabled = textOf(
      await render(StripeAccountMigratedEmail({ ...props, payoutsEnabled: true, locale })),
    );
    assert.ok(!enabled.includes(messages.payoutsPending), `${locale}: no bank line once paid out`);
  }
});

test("the French e-mail keeps its exact words", () => {
  const messages = getEmailTranslations("fr").stripeAccountMigrated;
  assert.equal(
    messages.title,
    "Vos nouveaux paiements arrivent maintenant sur votre propre compte Stripe.",
  );
  assert.equal(
    messages.firstPayout,
    "Stripe applique un délai au premier versement d'un nouveau compte, souvent de 7 à 14 jours selon votre pays et votre activité ; la date figure dans votre tableau de bord Stripe.",
  );
  assert.equal(
    messages.payoutsPending,
    "Stripe doit encore valider votre compte bancaire pour vos versements.",
  );
});
